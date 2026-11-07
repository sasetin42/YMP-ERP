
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
import { MoreHorizontal, PlusCircle, Trash2, Search, Calendar as CalendarIcon, Check, ChevronsUpDown, Eye, X, Edit } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { PurchaseRequest } from '@/lib/data';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Calendar } from '../ui/calendar';
import { cn } from '@/lib/utils';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../ui/command';
import type { Client } from '../customer-tab';

const getStatusBadgeVariant = (status: string) => {
  switch (status.toLowerCase()) {
    case "pending": return "bg-yellow-100 text-yellow-800";
    case "approved": return "bg-green-100 text-green-800";
    case "rejected": return "bg-red-100 text-red-800";
    case "ordered": return "bg-info/10 text-info";
    default: return "secondary";
  }
};

const getUrgencyBadgeVariant = (urgency: 'Low' | 'Medium' | 'High') => {
    switch (urgency) {
        case 'High': return 'bg-red-500 hover:bg-red-600';
        case 'Medium': return 'bg-info hover:bg-info/90';
        case 'Low': return 'bg-muted-foreground/40 hover:bg-muted-foreground/60';
        default: return 'bg-muted-foreground/40 hover:bg-muted-foreground/60';
    }
}

interface PurchaseRequestTabProps {
    purchaseRequests?: PurchaseRequest[];
}

export function PurchaseRequestTab({ purchaseRequests: initialRequests }: PurchaseRequestTabProps) {
    const { data: employees } = useCollection<any>('employees');
    const { data: allClients } = useCollection<Client>('clients');
    const { data: fetchedRequests, loading } = useCollection<PurchaseRequest>('purchaseRequests');

    const purchaseRequests = initialRequests || fetchedRequests;
    
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isViewOpen, setIsViewOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [selectedRequest, setSelectedRequest] = useState<PurchaseRequest | null>(null);
    const [formData, setFormData] = useState<Partial<PurchaseRequest>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();
    const [isEmployeeComboboxOpen, setIsEmployeeComboboxOpen] = useState(false);

    const suppliers = useMemo(() => (allClients || []).filter(c => c.role === 'Partner' || c.role === 'Supplier'), [allClients]);

    const filteredRequests = useMemo(() => {
        return (purchaseRequests || []).filter(pr => 
            pr.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
            pr.requestedBy.toLowerCase().includes(searchTerm.toLowerCase()) ||
            pr.department.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a,b) => new Date(b.requestDate).getTime() - new Date(a.requestDate).getTime());
    }, [purchaseRequests, searchTerm]);

    const handleOpenForm = () => {
        const currentYear = new Date().getFullYear();
        const yearPrefix = `PR-${currentYear}-`;

        const requestsFromThisYear = (purchaseRequests || []).filter(pr => pr.id && pr.id.startsWith(yearPrefix));
        const lastIdNumber = requestsFromThisYear.reduce((maxId, pr) => {
            const numPart = parseInt(pr.id.split('-')[2] || '0', 10);
            return Math.max(maxId, numPart);
        }, 0);

        const newId = `${yearPrefix}${String(lastIdNumber + 1).padStart(3, '0')}`;
        
        setFormData({
            id: newId,
            requestDate: format(new Date(), 'yyyy-MM-dd'),
            status: 'Pending',
            items: [{ name: '', quantity: 1, urgency: 'Medium', estPrice: 0, notes: '' }],
            requestedBy: '',
            department: '',
            expectedDate: '',
        });
        setIsFormOpen(true);
    };
    
    const handleOpenView = (request: PurchaseRequest) => {
        setSelectedRequest(request);
        setFormData(JSON.parse(JSON.stringify(request))); // Deep copy for editing
        setIsEditMode(false);
        setIsViewOpen(true);
    }

    const handleItemChange = (index: number, field: 'name' | 'quantity' | 'notes' | 'urgency' | 'estPrice', value: any) => {
        const items = [...(formData.items || [])];
        items[index] = { ...items[index], [field]: value };
        setFormData(prev => ({ ...prev, items }));
    };

    const addItem = () => {
        setFormData(prev => ({ ...prev, items: [...(prev.items || []), { name: '', quantity: 1, urgency: 'Medium', estPrice: 0, notes: '' }] }));
    };
    
    const removeItem = (index: number) => {
        setFormData(prev => ({ ...prev, items: prev.items?.filter((_, i) => i !== index) }));
    };

    const handleSave = async () => {
        if (!formData.requestedBy || !formData.department || (formData.items || []).length === 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill all required fields.'});
            return;
        }
        const totalAmount = (formData.items || []).reduce((sum, item) => sum + (item.estPrice * item.quantity), 0);
        
        const { id, ...dataToSave } = formData;

        await addDocument('purchaseRequests', { ...dataToSave, id: formData.id, totalAmount });
        toast({ title: "Success", description: `Purchase Request ${formData.id} has been created.` });
        setIsFormOpen(false);
    };

    const handleUpdate = async () => {
        if (!selectedRequest || !formData.id) return;
        const totalAmount = (formData.items || []).reduce((sum, item) => sum + (item.estPrice * item.quantity), 0);
        
        const { id, ...dataToUpdate } = formData;
        const updatedRequest = { ...dataToUpdate, totalAmount };
        
        await updateDocument('purchaseRequests', selectedRequest.id, updatedRequest);
        toast({ title: 'Success', description: 'Purchase request updated.'});
        setIsViewOpen(false);
        setIsEditMode(false);
    }
    
    const handleStatusUpdate = async (id: string, status: PurchaseRequest['status']) => {
        await updateDocument('purchaseRequests', id, { status });
        toast({ title: 'Status Updated', description: `Request ${id} marked as ${status}.`});
    };
    
    const handleRequesterSelect = (employeeId: string) => {
        const employee = employees.find(e => e.id === employeeId);
        if (employee) {
            setFormData(prev => ({
                ...prev,
                requestedBy: employee.name,
                department: employee.department || 'N/A'
            }));
        }
    }
    
    const totalAmount = useMemo(() => {
        return (formData.items || []).reduce((sum, item) => sum + (item.quantity * (item.estPrice || 0)), 0);
    }, [formData.items]);

    return (
        <>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Purchase Requests</CardTitle>
                        <CardDescription>Create and track internal requests for materials or services.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search requests..." className="pl-8" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                        </div>
                        <Button onClick={handleOpenForm}>
                            <PlusCircle className="mr-2 h-4 w-4" /> Create Request
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Request ID</TableHead>
                                <TableHead>Requested By</TableHead>
                                <TableHead>Req. Date</TableHead>
                                <TableHead>Exp. Date</TableHead>
                                <TableHead>Total Amount</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {(filteredRequests || []).map((pr) => (
                                <TableRow key={pr.id}>
                                    <TableCell className="font-medium">{pr.id}</TableCell>
                                    <TableCell>
                                        <div className="font-medium">{pr.requestedBy}</div>
                                        <div className="text-sm text-muted-foreground">{pr.department}</div>
                                    </TableCell>
                                    <TableCell>{format(new Date(pr.requestDate), 'MMM dd, yyyy')}</TableCell>
                                    <TableCell>{pr.expectedDate ? format(new Date(pr.expectedDate), 'MMM dd, yyyy') : 'N/A'}</TableCell>
                                    <TableCell>₱{(pr.totalAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    <TableCell><Badge className={getStatusBadgeVariant(pr.status)}>{pr.status}</Badge></TableCell>
                                    <TableCell className="text-right">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => handleOpenView(pr)}>
                                                    <Eye className="mr-2 h-4 w-4" /> View Details
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => handleStatusUpdate(pr.id, 'Approved')} disabled={pr.status !== 'Pending'}>
                                                    <Check className="mr-2 h-4 w-4 text-green-600" /> Approve
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => handleStatusUpdate(pr.id, 'Rejected')} disabled={pr.status !== 'Pending'} className="text-destructive focus:text-destructive">
                                                    <X className="mr-2 h-4 w-4" /> Reject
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

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Create Purchase Request</DialogTitle>
                        <DialogDescription>Fill in the details below to create a new material or service request.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="p-4 border rounded-lg bg-muted/30 space-y-4">
                             <div className="space-y-2">
                                <Label htmlFor="supplier">Suggested Supplier (Optional)</Label>
                                <Select>
                                    <SelectTrigger><SelectValue placeholder="Select a preferred supplier"/></SelectTrigger>
                                    <SelectContent>
                                        {(suppliers || []).map(s => <SelectItem key={s.id} value={s.id}>{s.companyName}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="requestedBy">Requested By</Label>
                                     <Popover open={isEmployeeComboboxOpen} onOpenChange={setIsEmployeeComboboxOpen}>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" role="combobox" className="w-full justify-between">
                                                {formData.requestedBy || "Select employee..."}
                                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                                            <Command>
                                                <CommandInput placeholder="Search employee..." />
                                                <CommandList><CommandEmpty>No employee found.</CommandEmpty>
                                                <CommandGroup>
                                                    {(employees || []).map((employee) => (
                                                        <CommandItem key={employee.id} value={employee.name} onSelect={() => { handleRequesterSelect(employee.id); setIsEmployeeComboboxOpen(false); }}>
                                                            <Check className={cn("mr-2 h-4 w-4", formData.requestedBy === employee.name ? "opacity-100" : "opacity-0")} />
                                                            {employee.name}
                                                        </CommandItem>
                                                    ))}
                                                </CommandGroup>
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="department">Sections</Label>
                                    <Input id="department" value={formData.department || ''} placeholder="Auto-filled" readOnly className="bg-card" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="requestDate">Date Requested</Label>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.requestDate ? format(new Date(formData.requestDate), 'PPP') : <span>Pick a date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <Calendar mode="single" selected={formData.requestDate ? new Date(formData.requestDate) : undefined} onSelect={(d) => setFormData(p => ({...p, requestDate: d ? format(d, 'yyyy-MM-dd') : undefined }))} />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                                 <div className="space-y-2">
                                    <Label htmlFor="expectedDate">Expected Date</Label>
                                     <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.expectedDate ? format(new Date(formData.expectedDate), 'PPP') : <span>Pick a date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <Calendar mode="single" selected={formData.expectedDate ? new Date(formData.expectedDate) : undefined} onSelect={(d) => setFormData(p => ({...p, expectedDate: d ? format(d, 'yyyy-MM-dd') : undefined }))} />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-2 pt-4">
                            <Label className="text-lg font-semibold">Items</Label>
                            <div className="border rounded-lg p-2 space-y-2 bg-muted/30">
                                {(formData.items || []).map((item, index) => (
                                    <div key={index} className="grid grid-cols-1 items-end gap-2 rounded-md bg-card p-2 shadow-sm sm:grid-cols-[1fr_100px_120px_140px_auto]">
                                        <div className="space-y-1"><Label className="text-xs">Item Name</Label><Input placeholder="e.g., Laptop" value={item.name} onChange={e => handleItemChange(index, 'name', e.target.value)}/></div>
                                        <div className="space-y-1"><Label className="text-xs">Quantity</Label><Input type="number" className="w-full" value={item.quantity} onChange={e => handleItemChange(index, 'quantity', e.target.valueAsNumber || 1)}/></div>
                                        <div className="space-y-1"><Label className="text-xs">Est. Price</Label><Input type="number" placeholder="0.00" className="w-full" value={item.estPrice} onChange={e => handleItemChange(index, 'estPrice', e.target.valueAsNumber || 0)}/></div>
                                        <div className="space-y-1">
                                            <Label className="text-xs">Urgency</Label>
                                            <Select value={item.urgency} onValueChange={(v: any) => handleItemChange(index, 'urgency', v)}>
                                                <SelectTrigger><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Low">Low</SelectItem>
                                                    <SelectItem value="Medium">Medium</SelectItem>
                                                    <SelectItem value="High">High</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <Button variant="ghost" size="icon" onClick={() => removeItem(index)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                    </div>
                                ))}
                            </div>
                            <Button variant="outline" size="sm" onClick={addItem} className="mt-2">Add Item</Button>
                        </div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button><Button onClick={handleSave}>Submit Request</Button></DialogFooter>
                </DialogContent>
            </Dialog>

             <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Purchase Request Details</DialogTitle>
                        <DialogDescription>
                            Complete information about the purchase request.
                        </DialogDescription>
                    </DialogHeader>
                    {selectedRequest && (
                    <div className="space-y-6 pt-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="grid grid-cols-2 gap-6">
                            <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Request Number</p>
                                <Input value={formData.id || ''} readOnly className="bg-muted border-none" />
                            </div>
                             <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Status</p>
                                <p><Badge className={getStatusBadgeVariant(formData.status || '')}>{formData.status}</Badge></p>
                            </div>
                            <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Requester</p>
                                <Input value={formData.requestedBy || ''} readOnly={!isEditMode} className={!isEditMode ? "bg-muted border-none" : ""} />
                            </div>
                             <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Sections</p>
                                 <Input value={formData.department || ''} readOnly className="bg-muted border-none" />
                            </div>
                            <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Request Date</p>
                                {isEditMode ? (
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.requestDate ? format(new Date(formData.requestDate), 'PPP') : <span>Pick a date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <Calendar mode="single" selected={formData.requestDate ? new Date(formData.requestDate) : undefined} onSelect={(d) => setFormData(p => ({...p, requestDate: d ? format(d, 'yyyy-MM-dd') : undefined }))} />
                                        </PopoverContent>
                                    </Popover>
                                ) : (
                                    <Input value={format(new Date(formData.requestDate || ''), 'MMM dd, yyyy')} readOnly className="bg-muted border-none" />
                                )}
                            </div>
                            <div className="space-y-1">
                                <p className="text-sm text-muted-foreground">Expected Date</p>
                                {isEditMode ? (
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.expectedDate ? format(new Date(formData.expectedDate), 'PPP') : <span>Pick a date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <Calendar mode="single" selected={formData.expectedDate ? new Date(formData.expectedDate) : undefined} onSelect={(d) => setFormData(p => ({...p, expectedDate: d ? format(d, 'yyyy-MM-dd') : undefined }))} />
                                        </PopoverContent>
                                    </Popover>
                                ) : (
                                    <Input value={formData.expectedDate ? format(new Date(formData.expectedDate), 'MMM dd, yyyy') : 'N/A'} readOnly className="bg-muted border-none" />
                                )}
                            </div>
                        </div>
                        
                        <div>
                            <p className="text-sm font-semibold text-muted-foreground mb-2">Requested Items</p>
                            <div className="border rounded-lg">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Item Name</TableHead>
                                            <TableHead>Qty</TableHead>
                                            <TableHead>Est. Price</TableHead>
                                            <TableHead>Urgency</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {formData.items?.map((item, index) => (
                                            <TableRow key={index}>
                                                <TableCell className="font-medium">
                                                    {isEditMode ? <Input value={item.name} onChange={e => handleItemChange(index, 'name', e.target.value)} /> : item.name}
                                                </TableCell>
                                                <TableCell>
                                                    {isEditMode ? <Input type="number" value={item.quantity} onChange={e => handleItemChange(index, 'quantity', e.target.valueAsNumber || 0)} className="w-20" /> : item.quantity}
                                                </TableCell>
                                                <TableCell>
                                                    {isEditMode ? <Input type="number" value={item.estPrice} onChange={e => handleItemChange(index, 'estPrice', e.target.valueAsNumber || 0)} className="w-28" /> : `₱${(item.estPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                                                </TableCell>
                                                <TableCell>
                                                    {isEditMode ? (
                                                        <Select value={item.urgency} onValueChange={(v: any) => handleItemChange(index, 'urgency', v)}>
                                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                                            <SelectContent><SelectItem value="Low">Low</SelectItem><SelectItem value="Medium">Medium</SelectItem><SelectItem value="High">High</SelectItem></SelectContent>
                                                        </Select>
                                                    ) : (
                                                        <Badge className={getUrgencyBadgeVariant(item.urgency)}>
                                                            {item.urgency}
                                                        </Badge>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                             <div className="flex justify-end mt-4">
                                <div className="w-64 space-y-2">
                                    <div className="flex justify-between font-bold text-lg">
                                        <span>Total Amount:</span>
                                        <span>₱{totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    )}
                    <DialogFooter>
                        {isEditMode ? (
                            <>
                                <Button variant="outline" onClick={() => setIsEditMode(false)}>Cancel</Button>
                                <Button onClick={handleUpdate}>Update Request</Button>
                            </>
                        ) : (
                             <div className="w-full flex justify-end">
                                <Button onClick={() => setIsEditMode(true)} disabled={selectedRequest?.status !== 'Pending'}>
                                    <Edit className="mr-2 h-4 w-4" />
                                    Edit Request
                                </Button>
                            </div>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
