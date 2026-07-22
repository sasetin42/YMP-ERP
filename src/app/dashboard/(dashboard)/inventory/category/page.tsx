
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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { PlusCircle, Edit, Trash2, MoreHorizontal, Loader2, CheckCircle } from "lucide-react";
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import type { Category } from '@/lib/data';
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
import { useToast } from '@/hooks/use-toast';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export default function CategoryPage() {
  const { data: categories, loading } = useCollection<Category>('categories');
  const { data: inventory } = useCollection<any>('inventory');
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
  const [formData, setFormData] = useState<Partial<Category>>({});
  const [itemToDelete, setItemToDelete] = useState<Category | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  
  const { toast } = useToast();

  const handleOpenForm = (mode: 'add' | 'edit', category?: Category) => {
    setFormMode(mode);
    setFormData(mode === 'add' ? {} : { ...category });
    setIsFormOpen(true);
  };

  const handleSave = async () => {
    if (!formData.name) {
      toast({ variant: 'destructive', title: 'Error', description: 'Category name is required.' });
      return;
    }
    setIsSaving(true);
    const { id: toastId, update } = toast({
      title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Saving Category...</span></div>,
    });

    try {
      if (formMode === 'add') {
        await addDocument('categories', { name: formData.name });
      } else {
        if (!formData.id) throw new Error("Category ID missing.");
        await updateDocument('categories', formData.id, { name: formData.name });
      }

      setTimeout(() => {
        update({
          id: toastId,
          title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Success</span></div>,
          description: `Category ${formMode === 'add' ? 'created' : 'updated'}.`
        });
        setIsFormOpen(false);
      }, 1000);

    } catch (error) {
      update({
        id: toastId,
        variant: 'destructive',
        title: 'Error',
        description: 'Failed to save category.'
      });
    } finally {
        setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!itemToDelete) return;
    if ((inventory || []).some((item: any) => item.category === itemToDelete.name)) {
        toast({
            variant: 'destructive',
            title: 'Deletion Failed',
            description: 'Cannot delete a category that is currently in use by products.'
        });
        setItemToDelete(null);
        return;
    }
    setIsSaving(true);
    try {
        await deleteDocument('categories', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Category Deleted' });
        setItemToDelete(null);
    } catch(e) {
        toast({ variant: 'destructive', title: 'Error', description: 'Failed to delete category.' });
    } finally {
        setIsSaving(false);
    }
  };
  
  const categoryUsage = useMemo(() => {
    if (!inventory) return () => 0;
    const usageMap = new Map<string, number>();
    (inventory || []).forEach((item: any) => {
      if (item.category) {
        usageMap.set(item.category, (usageMap.get(item.category) || 0) + 1);
      }
    });
    return (categoryName: string) => usageMap.get(categoryName) || 0;
  }, [inventory]);

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Product Categories</CardTitle>
            <CardDescription>Organize your inventory by creating and managing product categories.</CardDescription>
          </div>
          <Button onClick={() => handleOpenForm('add')}>
            <PlusCircle className="mr-2 h-4 w-4" /> Add Category
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category Name</TableHead>
                <TableHead>Products</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(categories || []).map(cat => (
                <TableRow key={cat.id}>
                  <TableCell className="font-medium">{cat.name}</TableCell>
                  <TableCell>{categoryUsage(cat.name)}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleOpenForm('edit', cat)}>
                          <Edit className="mr-2 h-4 w-4" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setItemToDelete(cat)} className="text-destructive focus:text-destructive">
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {(!categories || categories.length === 0) && (
                <TableRow>
                    <TableCell colSpan={3} className="text-center h-24">
                        {loading ? 'Loading categories...' : 'No categories found. Add one to get started.'}
                    </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{formMode === 'add' ? 'Add New Category' : 'Edit Category'}</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Category Name</Label>
              <Input id="name" value={formData.name || ''} onChange={e => setFormData(p => ({ ...p, name: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the category: <span className="font-semibold">{itemToDelete?.name}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
