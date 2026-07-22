
'use client';

import NextImage from 'next/image';
import { useState, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useCollection, addDocument, deleteDocument } from '@/lib/firestore';
import { Search, PlusCircle, Download, Trash2, FileText, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { processAndUploadImage } from '@/lib/image-utils';

interface CompanyDocument {
    id: string;
    documentName: string;
    category: string;
    uploadDate: string;
    fileUrl: string;
    fileType: string;
    fileName: string;
}

const CATEGORIES = ["Policy", "Handbook", "Memo", "Form", "Other"];

export function CompanyDocumentsTab() {
    const { data: documents, loading: loadingDocuments } = useCollection<CompanyDocument>('companyDocuments');
    const [searchTerm, setSearchTerm] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [isUploadOpen, setIsUploadOpen] = useState(false);
    const [docToDelete, setDocToDelete] = useState<CompanyDocument | null>(null);
    const [docToPreview, setDocToPreview] = useState<CompanyDocument | null>(null);

    const [uploadFormData, setUploadFormData] = useState<{
        documentName: string;
        category: string;
        file: File | null;
    }>({ documentName: '', category: CATEGORIES[0], file: null });
    
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();
    const [isUploading, setIsUploading] = useState(false);

    const filteredDocuments = useMemo(() => {
        return (documents || []).filter(doc => {
            const searchMatch = doc.documentName.toLowerCase().includes(searchTerm.toLowerCase());
            const categoryMatch = categoryFilter === 'all' || doc.category === categoryFilter;
            return searchMatch && categoryMatch;
        }).sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime());
    }, [documents, searchTerm, categoryFilter]);

    const handleUploadClick = () => {
        setUploadFormData({ documentName: '', category: CATEGORIES[0], file: null });
        setIsUploadOpen(true);
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            if (file.size > 5 * 1024 * 1024) { // 5MB limit
                toast({ variant: 'destructive', title: 'File too large', description: 'Please select a file smaller than 5MB.' });
                return;
            }
            setUploadFormData(prev => ({ ...prev, file }));
        }
    };

    const handleSaveDocument = async () => {
        if (!uploadFormData.file || !uploadFormData.documentName.trim()) {
            toast({ variant: 'destructive', title: 'Missing Information', description: 'Please provide a document name and select a file.' });
            return;
        }
        setIsUploading(true);

        try {
             const downloadURL = await processAndUploadImage({
                file: uploadFormData.file,
                path: 'company-documents',
                maxSizeKB: 5120, // 5MB
            });

            const newDocument: Omit<CompanyDocument, 'id'> = {
                documentName: uploadFormData.documentName.trim(),
                category: uploadFormData.category,
                uploadDate: new Date().toISOString(),
                fileUrl: downloadURL,
                fileType: uploadFormData.file!.type,
                fileName: uploadFormData.file!.name,
            };
            await addDocument('companyDocuments', newDocument);
            toast({ title: 'Document Uploaded', description: `${uploadFormData.file!.name} has been saved.` });
            setIsUploadOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Upload Failed', description: error.message });
        } finally {
            setIsUploading(false);
        }
    };

    const handleDeleteDocument = async () => {
        if (!docToDelete) return;
        await deleteDocument('companyDocuments', docToDelete.id);
        toast({ variant: 'destructive', title: 'Document Deleted' });
        setDocToDelete(null);
    };

    const handleDownload = (doc: CompanyDocument) => {
        window.open(doc.fileUrl, '_blank');
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div>
                            <CardTitle>Company Document Repository</CardTitle>
                            <CardDescription>A centralized location for company-wide documents such as policies, handbooks, and official announcements.</CardDescription>
                        </div>
                        <Button onClick={handleUploadClick}>
                            <PlusCircle className="mr-2 h-4 w-4"/>
                            Upload Document
                        </Button>
                    </div>
                     <div className="flex flex-col md:flex-row items-center gap-2 pt-4">
                        <div className="relative flex-1 w-full">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search documents..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                        </div>
                        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                            <SelectTrigger className="w-full md:w-[240px]">
                                <SelectValue placeholder="All Categories" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Categories</SelectItem>
                                {CATEGORIES.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Document Name</TableHead>
                                <TableHead>Category</TableHead>
                                <TableHead>Upload Date</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loadingDocuments ? (
                                <TableRow><TableCell colSpan={4} className="h-24 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></TableCell></TableRow>
                            ) : filteredDocuments.length > 0 ? (
                                filteredDocuments.map(doc => (
                                    <TableRow key={doc.id}>
                                        <TableCell className="font-medium">
                                            <Button variant="link" className="p-0 h-auto" onClick={() => setDocToPreview(doc)}>
                                                <FileText className="mr-2 h-4 w-4"/> {doc.documentName}
                                            </Button>
                                        </TableCell>
                                        <TableCell><Badge variant="outline">{doc.category}</Badge></TableCell>
                                        <TableCell>{format(new Date(doc.uploadDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" onClick={() => handleDownload(doc)}><Download className="h-4 w-4"/></Button>
                                            <Button variant="ghost" size="icon" onClick={() => setDocToDelete(doc)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={4} className="h-24 text-center">No company documents found.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
            
            <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Upload Company Document</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="doc-name">Document Name</Label>
                            <Input id="doc-name" value={uploadFormData.documentName} onChange={e => setUploadFormData(p => ({...p, documentName: e.target.value}))} placeholder="e.g., Employee Handbook 2024" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="doc-category">Category</Label>
                            <Select value={uploadFormData.category} onValueChange={(v: any) => setUploadFormData(p => ({...p, category: v}))}>
                                <SelectTrigger id="doc-category"><SelectValue/></SelectTrigger>
                                <SelectContent>{CATEGORIES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="file-upload">File (Max 5MB)</Label>
                            <Input id="file-upload" type="file" ref={fileInputRef} onChange={handleFileSelect} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsUploadOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveDocument} disabled={isUploading}>
                            {isUploading && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                            Upload
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

             <Dialog open={!!docToPreview} onOpenChange={() => setDocToPreview(null)}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{docToPreview?.documentName}</DialogTitle>
                        <DialogDescription>{docToPreview?.fileName}</DialogDescription>
                    </DialogHeader>
                    <div className="my-4 max-h-[70vh] overflow-auto">
                        {docToPreview?.fileType.startsWith('image/') ? (
                            <div className="relative w-full h-[60vh]">
                                <NextImage 
                                    src={docToPreview.fileUrl} 
                                    alt={docToPreview.documentName} 
                                    fill
                                    className="object-contain"
                                    unoptimized
                                />
                            </div>
                        ) : (
                            <iframe src={docToPreview?.fileUrl} className="w-full h-[60vh]" title={docToPreview?.documentName}></iframe>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>This will permanently delete the document: <span className="font-semibold">{docToDelete?.documentName}</span>.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteDocument} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
