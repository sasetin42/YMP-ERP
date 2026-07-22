
      
'use client';

import { useState, useRef, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import { PlusCircle, Megaphone, Edit, Trash2, Loader2, CheckCircle, Calendar as CalendarIcon, Upload, Image as ImageIcon } from 'lucide-react';
import { format } from 'date-fns';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import Image from 'next/image';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { DateRange } from 'react-day-picker';
import { cn, toJSDate } from '@/lib/utils';


interface Announcement {
    id: string;
    title: string;
    content: string;
    imageUrl?: string;
    createdAt: string;
    status: 'Published' | 'Draft';
    category: 'General' | 'HR' | 'Events' | 'Operations';
    priority: 'High' | 'Medium' | 'Low';
    targetDepartments: string[]; // Array of department IDs, or ['all']
    startDate?: string; // ISO String
    endDate?: string; // ISO String
    scheduledAt?: string; // ISO String for scheduled date
}

const getPriorityBadgeVariant = (priority: Announcement['priority']) => {
    switch (priority) {
        case 'High': return 'bg-red-100 text-red-800 border-red-200';
        case 'Medium': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Low': return 'bg-blue-100 text-blue-800 border-blue-200';
        default: return 'outline';
    }
}

const getStatusBadgeVariant = (status: Announcement['status']) => {
    switch (status) {
        case 'Published': return 'bg-green-100 text-green-800 border-green-200';
        case 'Draft': return 'bg-gray-100 text-gray-700 border-gray-200';
        default: return 'outline';
    }
}

export default function AnnouncementsPage() {
    const { hasPermission } = useAuthPermission();
    const canManageAnnouncements = hasPermission('announcements:write');
    const { data: announcements, loading } = useCollection<Announcement>('announcements');
    const { data: departments } = useCollection<any>('departments');
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formData, setFormData] = useState<Partial<Announcement>>({});
    const [itemToDelete, setItemToDelete] = useState<Announcement | null>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();

    const sortedAnnouncements = (announcements || [])
      .sort((a, b) => {
        const dateA = toJSDate(a.createdAt);
        const dateB = toJSDate(b.createdAt);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.getTime() - dateA.getTime();
      });

    const handleOpenForm = (mode: 'add' | 'edit', item?: Announcement) => {
        setFormMode(mode);
        setFormData(mode === 'add' ? {
            status: 'Draft',
            category: 'General',
            priority: 'Medium',
            targetDepartments: ['all']
        } : { ...item });
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Announcement, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };
    
    const handleDateRangeChange = (range: DateRange | undefined) => {
        setFormData(prev => ({
            ...prev,
            startDate: range?.from?.toISOString(),
            endDate: range?.to?.toISOString(),
        }));
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                const MAX_HEIGHT = 450;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        width = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);
                
                const webpDataUrl = canvas.toDataURL('image/webp', 0.85); // 0.85 quality
                
                const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
                if (sizeInBytes > 200 * 1024) { // 200KB limit
                    toast({
                        variant: 'destructive',
                        title: 'Upload Failed',
                        description: `Image is too large (${(sizeInBytes / 1024).toFixed(1)}KB). Please use an image under 200KB.`,
                    });
                } else {
                    handleFormChange('imageUrl', webpDataUrl);
                    toast({
                        title: 'Image Uploaded',
                        description: `The image is ready to be saved. (Size: ${(sizeInBytes/1024).toFixed(1)}KB)`,
                    });
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };
    
    const handleSave = async (status: 'Published' | 'Draft') => {
        if (!formData.title || !formData.content) {
            toast({ variant: 'destructive', title: 'Error', description: 'Title and content are required.' });
            return;
        }

        const { id: toastId, update } = toast({
          title: "Saving Announcement...",
        });

        try {
            const dataToSave = { ...formData, status };

            if (formMode === 'add') {
                await addDocument('announcements', {
                    ...dataToSave,
                    createdAt: new Date().toISOString(),
                });
            } else {
                const id = formData.id;
                if (!id) throw new Error("Announcement ID missing.");
                const { id: _, ...updateData } = dataToSave;
                await updateDocument('announcements', id, updateData);
            }
            
            setTimeout(() => {
                update({
                    id: toastId,
                    title: "Success",
                    description: `Announcement saved as ${status}.`
                });
            }, 1000);
            setIsFormOpen(false);

        } catch (error) {
            update({
                id: toastId,
                variant: 'destructive',
                title: 'Error',
                description: 'Failed to save announcement.'
            });
        }
    };
    
    const handleDelete = async () => {
        if (!itemToDelete || !itemToDelete.id) return;
        await deleteDocument('announcements', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Announcement Deleted' });
        setItemToDelete(null);
    };

    const getDepartmentNames = (targetDepartments: string[] | undefined) => {
        if (!targetDepartments || targetDepartments.includes('all')) return 'All Departments';
        return targetDepartments.map(id => departments?.find((d: any) => d.id === id)?.name || id).join(', ');
    };


    return (
        <>
            <div className="space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-3xl font-bold">Announcements</h1>
                        <p className="text-muted-foreground">Keep your team informed with company-wide updates.</p>
                    </div>
                    {canManageAnnouncements && (
                        <Button onClick={() => handleOpenForm('add')}>
                            <PlusCircle className="mr-2 h-4 w-4" /> New Announcement
                        </Button>
                    )}
                </div>

                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {loading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                            <Card key={i} className="animate-pulse">
                                <CardHeader><div className="h-6 bg-muted rounded w-3/4"></div></CardHeader>
                                <CardContent className="space-y-2"><div className="h-4 bg-muted rounded w-full"></div><div className="h-4 bg-muted rounded w-2/3"></div></CardContent>
                                <CardFooter><div className="h-4 bg-muted rounded w-1/2"></div></CardFooter>
                            </Card>
                        ))
                    ) : sortedAnnouncements.length > 0 ? (
                        sortedAnnouncements.map(item => (
                            <Card key={item.id} className="flex flex-col">
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle>{item.title}</CardTitle>
                                        {canManageAnnouncements && (
                                            <div>
                                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleOpenForm('edit', item)}><Edit className="h-4 w-4" /></Button>
                                                <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setItemToDelete(item)}><Trash2 className="h-4 w-4" /></Button>
                                            </div>
                                        )}
                                    </div>
                                    <CardDescription>Created at: {(() => {
                                        const date = toJSDate(item.createdAt);
                                        return date ? format(date, 'MMMM dd, yyyy - hh:mm a') : 'Unknown Date';
                                    })()}</CardDescription>
                                    <div className="flex flex-wrap gap-2 pt-2">
                                        <Badge variant="outline" className={cn(getStatusBadgeVariant(item.status))}>{item.status}</Badge>
                                        <Badge variant="outline">{item.category}</Badge>
                                        <Badge variant="outline" className={cn(getPriorityBadgeVariant(item.priority))}>{item.priority} Priority</Badge>
                                    </div>
                                </CardHeader>
                                <CardContent className="flex-grow">
                                    {item.imageUrl && <Image src={item.imageUrl} alt={item.title} width={400} height={200} className="rounded-md mb-4 object-cover" data-ai-hint="announcement image"/>}
                                    <p className="text-sm whitespace-pre-wrap">{item.content}</p>
                                </CardContent>
                                <CardFooter className="text-xs text-muted-foreground">
                                    Visible to: {getDepartmentNames(item.targetDepartments)}
                                </CardFooter>
                            </Card>
                        ))
                    ) : (
                        <Card className="md:col-span-2 lg:col-span-3 text-center p-12">
                            <Megaphone className="mx-auto h-12 w-12 text-muted-foreground" />
                            <h3 className="mt-4 text-lg font-semibold">No Announcements Yet</h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {canManageAnnouncements ? 'Click "New Announcement" to post an update for your team.' : 'Check back later for company updates.'}
                            </p>
                        </Card>
                    )}
                </div>
            </div>

            {canManageAnnouncements && (
                <>
                    <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                        <DialogContent className="max-w-6xl">
                            <DialogHeader>
                                <DialogTitle>{formMode === 'add' ? 'Create New Announcement' : 'Edit Announcement'}</DialogTitle>
                            </DialogHeader>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 py-4 max-h-[70vh] overflow-y-auto px-6">
                                <div className="space-y-6">
                                    <div className="space-y-2">
                                        <Label htmlFor="title">Title</Label>
                                        <Input id="title" value={formData.title || ''} onChange={e => handleFormChange('title', e.target.value)} placeholder="e.g., Company Holiday Schedule" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="content">Content</Label>
                                        <Textarea id="content" value={formData.content || ''} onChange={e => handleFormChange('content', e.target.value)} className="min-h-[200px]" placeholder="Enter the announcement details here..." />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Category</Label>
                                            <Select value={formData.category} onValueChange={(v: any) => handleFormChange('category', v)}>
                                                <SelectTrigger><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="General">General</SelectItem>
                                                    <SelectItem value="HR">HR</SelectItem>
                                                    <SelectItem value="Events">Events</SelectItem>
                                                    <SelectItem value="Operations">Operations</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                         <div className="space-y-2">
                                            <Label>Priority</Label>
                                            <Select value={formData.priority} onValueChange={(v: any) => handleFormChange('priority', v)}>
                                                <SelectTrigger><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="High">High</SelectItem>
                                                    <SelectItem value="Medium">Medium</SelectItem>
                                                    <SelectItem value="Low">Low</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                     <div className="space-y-2">
                                        <Label>Target Audience</Label>
                                        <Select 
                                            value={formData.targetDepartments?.includes('all') ? 'all' : formData.targetDepartments?.[0]}
                                            onValueChange={(v) => handleFormChange('targetDepartments', v === 'all' ? ['all'] : [v])}
                                        >
                                            <SelectTrigger><SelectValue placeholder="Select audience"/></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="all">All Departments</SelectItem>
                                                {(departments || []).map((d: any) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Schedule Date (Optional)</Label>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                                    {formData.scheduledAt ? format(new Date(formData.scheduledAt), 'PPP') : <span>Set a date</span>}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0">
                                                <Calendar
                                                    mode="single"
                                                    selected={formData.scheduledAt ? new Date(formData.scheduledAt) : undefined}
                                                    onSelect={(date) => handleFormChange('scheduledAt', date?.toISOString())}
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                     <div className="space-y-2">
                                        <Label>Visibility Dates (Optional)</Label>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                                    {formData.startDate && formData.endDate ? (
                                                        `${format(new Date(formData.startDate), 'LLL dd, y')} - ${format(new Date(formData.endDate), 'LLL dd, y')}`
                                                    ) : <span>Set a date range</span>}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0">
                                                <Calendar
                                                    mode="range"
                                                    selected={{ from: formData.startDate ? new Date(formData.startDate) : undefined, to: formData.endDate ? new Date(formData.endDate) : undefined }}
                                                    onSelect={handleDateRangeChange}
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <Label>Live Preview</Label>
                                    <Card className="flex flex-col">
                                        <CardHeader>
                                            <CardTitle>{formData.title || 'Announcement Title'}</CardTitle>
                                            <CardDescription>Created at: {(() => {
                                                const date = toJSDate(formData.createdAt || Date.now());
                                                return date ? format(date, 'MMMM dd, yyyy - hh:mm a') : 'Unknown Date';
                                            })()}</CardDescription>
                                            {formData.scheduledAt && <CardDescription>Scheduled for: {(() => {
                                                const date = toJSDate(formData.scheduledAt);
                                                return date ? format(date, 'MMMM dd, yyyy') : 'Unknown Date';
                                            })()}</CardDescription>}
                                            <div className="flex flex-wrap gap-2 pt-2">
                                                <Badge variant="outline" className={cn(getStatusBadgeVariant(formData.status || 'Draft'))}>{formData.status || 'Draft'}</Badge>
                                                <Badge variant="outline">{formData.category}</Badge>
                                                <Badge variant="outline" className={cn(getPriorityBadgeVariant(formData.priority || 'Medium'))}>{formData.priority} Priority</Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="flex-grow">
                                            {formData.imageUrl ? (
                                                 <Image src={formData.imageUrl} alt="Preview" width={400} height={200} className="rounded-md mb-4 object-cover" />
                                            ) : (
                                                <div className="w-full aspect-video bg-muted rounded-md mb-4 flex items-center justify-center">
                                                    <ImageIcon className="h-12 w-12 text-muted-foreground"/>
                                                </div>
                                            )}
                                            <p className="text-sm whitespace-pre-wrap">{formData.content || 'Your announcement content will appear here...'}</p>
                                        </CardContent>
                                         <CardFooter className="text-xs text-muted-foreground">
                                            Visible to: {getDepartmentNames(formData.targetDepartments)}
                                        </CardFooter>
                                    </Card>
                                    <div className="space-y-2">
                                        <Label>Image (Optional, max 200KB)</Label>
                                        <Input type="file" ref={imageInputRef} accept="image/*" onChange={handleImageUpload} />
                                    </div>
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                                <Button variant="secondary" onClick={() => handleSave('Draft')}>Save as Draft</Button>
                                <Button onClick={() => handleSave('Published')}>Publish Announcement</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    This will permanently delete the announcement: <span className="font-semibold">{itemToDelete?.title}</span>.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </>
            )}
        </>
    );
}

