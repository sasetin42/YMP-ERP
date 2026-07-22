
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, Search, Edit, UserX, Eye, KeyRound, Trash2, ClipboardList } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useCollection } from '@/lib/firestore';
import type { SalesOrder, Invoice } from '@/lib/data';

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

interface CustomerTabProps {
    clients: Client[];
    handleOpenDialog: (mode: 'addClient' | 'editClient' | 'viewClient', data?: Client) => void;
    setItemToDelete: (client: Client | null) => void;
    handleToggleClientStatus: (client: Client) => void;
}


export function CustomerTab({ clients, handleOpenDialog, setItemToDelete, handleToggleClientStatus }: CustomerTabProps) {
    const [clientSearchTerm, setClientSearchTerm] = useState('');
    
    const filteredClients = useMemo(() => {
        return (clients || []).filter(client =>
            (client.companyName?.toLowerCase() || '').includes(clientSearchTerm.toLowerCase()) ||
            (client.contactName?.toLowerCase() || '').includes(clientSearchTerm.toLowerCase()) ||
            (client.email?.toLowerCase() || '').includes(clientSearchTerm.toLowerCase()) ||
            (client.code?.toLowerCase() || '').includes(clientSearchTerm.toLowerCase())
        ).filter(client => client.role === 'Customer' || client.role === 'Standard' || client.role === 'VIP')
         .sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    }, [clients, clientSearchTerm]);


    return (
        <>
            <Card>
                <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div>
                        <CardTitle>Customer Database</CardTitle>
                    </div>
                    <div className='flex items-center gap-2 w-full md:w-auto'>
                        <div className="relative flex-1 md:flex-initial">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search customers by code, name, or contact..."
                                className="pl-8"
                                value={clientSearchTerm}
                                onChange={e => setClientSearchTerm(e.target.value)}
                            />
                        </div>
                        <Button onClick={() => handleOpenDialog('addClient')}>
                            <PlusCircle className='mr-2 h-4 w-4' />
                            Add Customer
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[30%]">Company</TableHead>
                                <TableHead className="w-[25%]">Contact</TableHead>
                                <TableHead>Balance</TableHead>
                                <TableHead className="whitespace-nowrap">Terms</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Customer P.O.s</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredClients.map(client => (
                            <TableRow key={client.id}>
                                <TableCell>
                                    <div className="flex items-center gap-3">
                                        <Avatar>
                                            <AvatarImage src={client.avatar} alt={client.companyName} />
                                            <AvatarFallback>{client.companyName.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                                        </Avatar>
                                        <div>
                                            <div className="font-semibold">{client.companyName}</div>
                                            <div className="text-xs text-muted-foreground">Customer ID: {client.code}</div>
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                     <div>
                                        <div className="font-semibold">{client.contactName}</div>
                                        <div className="text-xs text-muted-foreground">{client.email}</div>
                                         <div className="text-xs text-muted-foreground">{client.phone}</div>
                                    </div>
                                </TableCell>
                                <TableCell>₱{(client.balance || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                <TableCell>{client.paymentTerms}</TableCell>
                                <TableCell><Badge className={cn('font-normal', getStatusBadgeVariant(client.status))}>{client.status}</Badge></TableCell>
                                <TableCell>
                                    <Button variant="outline" size="sm">
                                        <ClipboardList className="mr-2 h-4 w-4"/> View P.O. List
                                    </Button>
                                </TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                                <MoreHorizontal className="h-4 w-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={() => handleOpenDialog('viewClient', client)}>
                                                <Eye className="mr-2 h-4 w-4" /> View
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => handleOpenDialog('editClient', client)}>
                                                <Edit className="mr-2 h-4 w-4" /> Edit
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => handleToggleClientStatus(client)}>
                                                {client.status === 'active' ? <UserX className="mr-2 h-4 w-4" /> : <KeyRound className="mr-2 h-4 w-4" />}
                                                {client.status === 'active' ? 'Deactivate' : 'Activate'}
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                onClick={() => setItemToDelete(client)}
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
        </>
    );
}
