
'use client';

import NextImage from 'next/image';
import { useState, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Folder, FolderKanban, FileArchive, Search, PlusCircle, Trash2, Download, FileText, Upload, Loader2, User } from "lucide-react";
import { useCollection, addDocument, deleteDocument } from '@/lib/firestore';
import type { Employee } from '@/hooks/useEmployeeForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { format } from 'date-fns';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { CompanyDocumentsTab } from '@/components/company-documents-tab';
import { processAndUploadImage } from '@/lib/image-utils';

interface EmployeeDocument {
    id: string;
    employeeId: string;
    employeeName: string;
    documentName: string;
    documentType: string;
    uploadDate: string;
    fileUrl: string;
    fileType: string;
    fileName: string;
}

const DOCUMENT_TYPES = ["Contract", "ID", "Certificate", "Performance Review", "Other"];

function EmployeeDocumentsTab() {
    const { data: employees, loading: loadingEmployees } = useCollection<Employee>('employees');
    const { data: documents, loading: loadingDocuments } = useCollection<EmployeeDocument>('employeeDocuments');
    const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [isUploadOpen, setIsUploadOpen] = useState(false);
    const [docToDelete, setDocToDelete] = useState<EmployeeDocument | null>(null);
    const [docToPreview, setDocToPreview] = useState<EmployeeDocument | null>(null);

    const [uploadFormData, setUploadFormData] = useState<{
        documentName: string;
        documentType: string;
        file: File | null;
    }>({ documentName: '', documentType: DOCUMENT_TYPES[0], file: null });
    
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();
    const [isUploading, setIsUploading] = useState(false);

    const filteredEmployees = useMemo(() => {
        return (employees || []).filter(emp => 
            emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            emp.employeeId.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [employees, searchTerm]);

    const employeeDocuments = useMemo(() => {
        if (!selectedEmployee) return [];
        return (documents || []).filter(doc => doc.employeeId === selectedEmployee.id)
            .sort((a,b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime());
    }, [documents, selectedEmployee]);

    const handleUploadClick = () => {
        if (!selectedEmployee) {
            toast({ variant: 'destructive', title: 'No Employee Selected', description: 'Please select an employee to upload a document for.' });
            return;
        }
        setUploadFormData({ documentName: '', documentType: DOCUMENT_TYPES[0], file: null });
        setIsUploadOpen(true);
    };
    
    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            if (file.size > 2 * 1024 * 1024) { // 2MB limit
                toast({ variant: 'destructive', title: 'File too large', description: 'Please select a file smaller than 2MB.' });
                return;
            }
            setUploadFormData(prev => ({ ...prev, file: file }));
        }
    }

    const handleSaveDocument = async () => {
        if (!selectedEmployee || !uploadFormData.file || !uploadFormData.documentName.trim()) {
            toast({ variant: 'destructive', title: 'Missing Information', description: 'Please provide a document name and select a file.' });
            return;
        }
        setIsUploading(true);
        
        try {
            const downloadURL = await processAndUploadImage({
                file: uploadFormData.file,
                path: `employee-documents/${selectedEmployee.id}`,
                maxSizeKB: 2048,
            });

            const newDocument: Omit<EmployeeDocument, 'id'> = {
                employeeId: selectedEmployee.id,
                employeeName: selectedEmployee.name,
                documentName: uploadFormData.documentName.trim(),
                documentType: uploadFormData.documentType,
                uploadDate: new Date().toISOString(),
                fileUrl: downloadURL,
                fileType: uploadFormData.file!.type,
                fileName: uploadFormData.file!.name,
            };
            await addDocument('employeeDocuments', newDocument);
            toast({ title: 'Document Uploaded', description: `${uploadFormData.file!.name} has been saved for ${selectedEmployee.name}.` });
            setIsUploadOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Upload Failed', description: error.message });
        } finally {
            setIsUploading(false);
        }
    };
    
    const handleDeleteDocument = async () => {
        if (!docToDelete) return;
        // Note: This does not delete the file from Firebase Storage. A production app would need a Cloud Function for this.
        await deleteDocument('employeeDocuments', docToDelete.id);
        toast({ variant: 'destructive', title: 'Document Deleted' });
        setDocToDelete(null);
    }
    
    const handleDownload = (doc: EmployeeDocument) => {
        window.open(doc.fileUrl, '_blank');
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] gap-6">
            <Card>
                <CardHeader>
                    <CardTitle>Employees</CardTitle>
                    <div className="relative pt-2">
                        <Search className="absolute left-2.5 top-4.5 h-4 w-4 text-muted-foreground" />
                        <Input placeholder="Search employee..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="max-h-[60vh] overflow-y-auto">
                        {filteredEmployees.map(emp => (
                            <button 
                                key={emp.id} 
                                className={`w-full text-left p-3 hover:bg-muted ${selectedEmployee?.id === emp.id ? 'bg-muted' : ''}`}
                                onClick={() => setSelectedEmployee(emp)}
                            >
                                <div className="flex items-center gap-3">
                                    <Avatar>
                                        <AvatarImage src={emp.profilePicture} />
                                        <AvatarFallback>{emp.name.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                                    </Avatar>
                                    <div>
                                        <p className="font-semibold text-sm">{emp.name}</p>
                                        <p className="text-xs text-muted-foreground">{emp.employeeId}</p>
                                    </div>
                                </div>
                            </button>
                        ))}
                    </div>
                </CardContent>
            </Card>
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center">
                         <div>
                            <CardTitle>
                                {selectedEmployee ? `${selectedEmployee.name}'s Documents` : 'Select an Employee'}
                            </CardTitle>
                            <CardDescription>
                                {selectedEmployee ? `Manage documents for ${selectedEmployee.designation}` : 'Choose an employee from the list to view their files.'}
                            </CardDescription>
                         </div>
                        <Button onClick={handleUploadClick} disabled={!selectedEmployee}>
                            <PlusCircle className="mr-2 h-4 w-4"/>
                            Upload Document
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Document Name</TableHead>
                                <TableHead>Type</TableHead>
                                <TableHead>Upload Date</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {selectedEmployee ? (
                                employeeDocuments.length > 0 ? (
                                    employeeDocuments.map(doc => (
                                        <TableRow key={doc.id}>
                                            <TableCell className="font-medium">
                                                <Button variant="link" className="p-0 h-auto" onClick={() => setDocToPreview(doc)}>
                                                    <FileText className="mr-2 h-4 w-4"/> {doc.documentName}
                                                </Button>
                                            </TableCell>
                                            <TableCell>{doc.documentType}</TableCell>
                                            <TableCell>{format(new Date(doc.uploadDate), 'MMM dd, yyyy')}</TableCell>
                                            <TableCell className="text-right">
                                                <Button variant="ghost" size="icon" onClick={() => handleDownload(doc)}><Download className="h-4 w-4"/></Button>
                                                <Button variant="ghost" size="icon" onClick={() => setDocToDelete(doc)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                     <TableRow>
                                        <TableCell colSpan={4} className="h-24 text-center">
                                            No documents found for this employee.
                                        </TableCell>
                                    </TableRow>
                                )
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                                        Please select an employee to view their documents.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Upload Document for {selectedEmployee?.name}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                         <div className="space-y-2">
                            <Label htmlFor="doc-name">Document Name</Label>
                            <Input id="doc-name" value={uploadFormData.documentName} onChange={e => setUploadFormData(p => ({...p, documentName: e.target.value}))} placeholder="e.g., Employment Contract" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="doc-type">Document Type</Label>
                            <Select value={uploadFormData.documentType} onValueChange={(v: any) => setUploadFormData(p => ({...p, documentType: v}))}>
                                <SelectTrigger id="doc-type"><SelectValue/></SelectTrigger>
                                <SelectContent>{DOCUMENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="file-upload">File (Max 2MB)</Label>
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
        </div>
    );
}

export default function DocumentManagementPage() {
    return (
        <Tabs defaultValue="employee">
            <TabsList className="mb-4">
                <TabsTrigger value="employee">Employee Documents</TabsTrigger>
                <TabsTrigger value="company">Company Documents</TabsTrigger>
                <TabsTrigger value="templates">Document Templates</TabsTrigger>
            </TabsList>
            <TabsContent value="employee">
                 <EmployeeDocumentsTab />
            </TabsContent>
            <TabsContent value="company">
                <CompanyDocumentsTab />
            </TabsContent>
            <TabsContent value="templates">
                <Card className="flex flex-col items-center justify-center text-center p-10 min-h-[400px]">
                    <CardHeader>
                        <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                            <FileArchive className="h-12 w-12 text-muted-foreground" />
                        </div>
                        <CardTitle className="mt-4">Document Templates</CardTitle>
                        <CardDescription>This feature is coming soon.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <p>Functionality to create and manage reusable document templates for contracts, letters, and other standard forms will be available here.</p>
                    </CardContent>
                </Card>
            </TabsContent>
        </Tabs>
    );
}
