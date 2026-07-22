

'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, Search, Edit, UserX, Eye, KeyRound, Trash2, Building, ClipboardList } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useCollection } from '@/lib/firestore';
import type { SalesOrder, Invoice } from '@/lib/data';
import { SalesOrderView } from '@/components/sales-order-tab';

interface Address {
    name: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    country: string;
    zipCode: string;
}

export interface Client {
    id: string;
    code: string;
    companyName: string;
    contactName: string;
    email: string;
    phone: string;
    balance?: number;
    taxNumber?: string;
    paymentTerms: string;
    billingAddress: Address;
    shippingAddress: Address;
    role: string;
    status: 'active' | 'inactive';
    avatar: string;
    performance?: 'Excellent' | 'Good' | 'Average' | 'Poor';
    rating?: number;
}

const getStatusBadgeVariant = (status: string) => {
    switch(status.toLowerCase()) {
        case 'active': return 'bg-green-100 text-green-800 border-green-200';
        case 'inactive': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'outline';
    }
}

interface SupplierTabProps {
    handleOpenDialog: (mode: 'addSupplier' | 'editSupplier' | 'viewSupplier', data?: Client) => void;
    setItemToDelete: (client: Client | null) => void;
}


export function SupplierTab({ handleOpenDialog, setItemToDelete }: SupplierTabProps) {
    const { data: allClients, loading } = useCollection<Client>('clients');
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();
    const { data: salesOrders } = useCollection<SalesOrder>('salesOrders');
    const { data: invoices } = useCollection<Invoice>('invoices');
    const [isPoModalOpen, setIsPoModalOpen] = useState(false);
    const [selectedCustomerPOs, setSelectedCustomerPOs] = useState<{ name: string, pos: SalesOrder[] }>({ name: '', pos: [] });
    const [isPoDetailsOpen, setIsPoDetailsOpen] = useState(false);
    const [selectedPoDetails, setSelectedPoDetails] = useState<SalesOrder | null>(null);
    
    const suppliers = useMemo(() => {
        return (allClients || []).filter((c: any) => c.role === 'Partner' || c.role === 'Supplier');
    }, [allClients]);

    const filteredSuppliers = useMemo(() => {
        return suppliers.filter(supplier =>
            (supplier.companyName?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (supplier.contactName?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (supplier.email?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (supplier.code?.toLowerCase() || '').includes(searchTerm.toLowerCase())
        );
    }, [suppliers, searchTerm]);

    const handleOpenPoModal = (client: Client) => {
        const customerPOs = (salesOrders || [])
            .filter(so => so.customerName === client.companyName && so.customerPoNumber)
            .sort((a, b) => (b.customerPoNumber || '').localeCompare(a.customerPoNumber || ''));
        setSelectedCustomerPOs({ name: client.companyName, pos: customerPOs });
        setIsPoModalOpen(true);
    };

    const handleViewPoDetails = (po: SalesOrder) => {
        setSelectedPoDetails(po);
        setIsPoModalOpen(false); // Close the list modal
        setIsPoDetailsOpen(true); // Open the details modal
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-3">
                        <Building className="h-8 w-8" />
                        <div>
                            <CardTitle className="text-2xl">Supplier Database</CardTitle>
                            <CardDescription>Comprehensive supplier records with performance tracking and accreditation status</CardDescription>
                        </div>
                    </div>
                     <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pt-4">
                        <div className="relative w-full md:max-w-md">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                            <Input
                                placeholder="Search suppliers by code, name, or contact..."
                                className="pl-10 text-base py-6"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <Button onClick={() => handleOpenDialog('addSupplier')} size="lg">
                            <PlusCircle className="mr-2 h-5 w-5" />
                            Add New Supplier
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[20%]">Company Name</TableHead>
                                <TableHead className="w-[15%]">Contact</TableHead>
                                <TableHead>Phone</TableHead>
                                <TableHead>TIN Number</TableHead>
                                <TableHead className="w-[20%]">Address</TableHead>
                                <TableHead>Payment Terms</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredSuppliers.map(supplier => (
                            <TableRow key={supplier.id}>
                                <TableCell>
                                    <div className="flex items-center gap-3">
                                        <Avatar>
                                            <AvatarImage src={supplier.avatar} alt={supplier.companyName} />
                                            <AvatarFallback>{supplier.companyName.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                                        </Avatar>
                                        <div>
                                            <div className="font-semibold">{supplier.companyName}</div>
                                            <div className="text-xs text-muted-foreground">Supplier ID: {supplier.code}</div>
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                     <div>
                                        <div className="font-semibold">{supplier.contactName}</div>
                                        <div className="text-xs text-muted-foreground">{supplier.email}</div>
                                    </div>
                                </TableCell>
                                <TableCell>{supplier.phone}</TableCell>
                                <TableCell>{supplier.taxNumber || 'N/A'}</TableCell>
                                <TableCell className="text-xs">{supplier.billingAddress?.address}</TableCell>
                                <TableCell>{supplier.paymentTerms}</TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                                <MoreHorizontal className="h-4 w-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={() => handleOpenDialog('viewSupplier', supplier)}>
                                                <Eye className="mr-2 h-4 w-4" /> View
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => handleOpenDialog('editSupplier', supplier)}>
                                                <Edit className="mr-2 h-4 w-4" /> Edit
                                            </DropdownMenuItem>
                                            <DropdownMenuItem 
                                                className="text-destructive focus:text-destructive"
                                                onClick={() => setItemToDelete(supplier)}
                                                >
                                                <Trash2 className="mr-2 h-4 w-4" /> Delete
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={isPoModalOpen} onOpenChange={setIsPoModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>P.O. History for {selectedCustomerPOs.name}</DialogTitle>
                        <DialogDescription>
                            A list of all customer purchase order numbers associated with this customer's sales orders.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-80 overflow-y-auto p-1">
                        {selectedCustomerPOs.pos.length > 0 ? (
                            <ul className="space-y-2">
                                {selectedCustomerPOs.pos.map((po, index) => (
                                    <li key={index} className="flex items-center justify-between rounded-md border p-3 text-sm">
                                        <span className="font-mono">{po.customerPoNumber}</span>
                                        <Button variant="outline" size="sm" onClick={() => handleViewPoDetails(po)}>
                                            View S.O.
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div className="text-center text-muted-foreground py-10">
                                <p>No P.O. numbers found for this customer.</p>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            
            <Dialog open={isPoDetailsOpen} onOpenChange={setIsPoDetailsOpen}>
                 <DialogContent className="max-w-3xl">
                    {selectedPoDetails && (
                        <SalesOrderView
                            order={selectedPoDetails}
                            customer={suppliers.find(c => c.companyName === selectedPoDetails.customerName)}
                            invoices={invoices || []}
                            onClose={() => setIsPoDetailsOpen(false)}
                            onReadyForInvoice={() => {}}
                            onEdit={() => {}}
                            onViewInvoice={() => {}}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
