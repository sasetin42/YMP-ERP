
'use client';

import React, { useState, useMemo } from 'react';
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
import { CheckCircle, Clock, Factory, Layers, Loader2, Package, Search } from "lucide-react";
import { useCollection, updateDocument, writeBatchOperation, addDocument } from '@/lib/firestore';
import { format, isToday, parseISO } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import type { WorkOrder, BillOfMaterials, InventoryItem, StockMovement } from '@/lib/inventoryData';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';


const getStatusBadgeVariant = (status: string) => {
    switch(status) {
        case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'In Progress': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'outline';
    }
}

export default function ProductionPage() {
    const { data: workOrders, loading: loadingWos } = useCollection<WorkOrder>('workOrders');
    const { data: boms, loading: loadingBoms } = useCollection<BillOfMaterials>('billOfMaterials');
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const [woToComplete, setWoToComplete] = useState<WorkOrder | null>(null);
    const { toast } = useToast();

    const inProgressWos = useMemo(() => {
        return (workOrders || [])
            .filter(wo => wo.status === 'In Progress')
            .map(wo => {
                const bom = (boms || []).find(b => b.id === wo.bomId);
                const components = bom?.components.map(c => {
                    const invItem = (inventory || []).find(i => i.id === c.itemId);
                    const required = c.quantity * wo.quantityToProduce;
                    const available = invItem?.quantity || 0;
                    return {
                        ...c,
                        stockAvailable: available,
                        requiredQuantity: required,
                        hasEnoughStock: available >= required,
                    }
                }) || [];
                
                const allMaterialsAvailable = components.every(c => c.hasEnoughStock);

                return {
                    ...wo,
                    components,
                    allMaterialsAvailable,
                }
            })
            .sort((a,b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
    }, [workOrders, boms, inventory]);

    const kpiData = useMemo(() => {
        const activeWos = inProgressWos.length;
        const completedToday = (workOrders || []).filter(wo => wo.status === 'Completed' && wo.completionDate && isToday(parseISO(wo.completionDate))).length;
        const unitsInProduction = inProgressWos.reduce((sum, wo) => sum + wo.quantityToProduce, 0);
        const pendingQc = 0; // Placeholder for future QC implementation
        return { activeWos, completedToday, unitsInProduction, pendingQc };
    }, [inProgressWos, workOrders]);
    
    const handleCompleteProduction = async () => {
        if (!woToComplete) return;

        const bom = boms.find(b => b.id === woToComplete.bomId);
        if (!bom) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not find Bill of Materials for this order.' });
            setWoToComplete(null);
            return;
        }
        
        const hasShortage = bom.components.some(comp => {
            const invItem = inventory.find(i => i.id === comp.itemId);
            return (invItem?.quantity || 0) < (comp.quantity * woToComplete.quantityToProduce);
        });

        if (hasShortage) {
            toast({ variant: 'destructive', title: 'Material Shortage', description: 'Cannot complete order, not enough materials in stock.' });
            setWoToComplete(null);
            return;
        }

        try {
            await writeBatchOperation(async (batch) => {
                // 1. Update finished good stock
                const product = inventory.find(i => i.id === woToComplete.productId);
                if (product) {
                    const newQuantity = (product.quantity || 0) + woToComplete.quantityToProduce;
                    updateDocument('inventory', product.id, { quantity: newQuantity }, batch);
                }

                // 2. Decrease raw material stock and create stock movement logs
                for (const component of bom.components) {
                    const material = inventory.find(i => i.id === component.itemId);
                    const quantityToConsume = component.quantity * woToComplete.quantityToProduce;
                    if (material) {
                        const newMaterialQty = (material.quantity || 0) - quantityToConsume;
                        updateDocument('inventory', material.id, { quantity: newMaterialQty }, batch);
                        
                        const movementLog: Omit<StockMovement, 'id'> = {
                            itemId: material.id,
                            type: 'Out',
                            quantity: quantityToConsume,
                            date: new Date().toISOString(),
                            reference: `WO-${woToComplete.workOrderId}`,
                            notes: `Consumed for production of ${woToComplete.productName}`
                        };
                        addDocument('stockMovements', movementLog, batch);
                    }
                }

                // 3. Update the Work Order status
                updateDocument('workOrders', woToComplete.id, { 
                    status: 'Completed',
                    completionDate: new Date().toISOString().split('T')[0] 
                }, batch);
            });
            
            toast({ title: 'Production Completed', description: `Work Order ${woToComplete.workOrderId} is now complete. Inventory has been updated.` });

        } catch (error) {
            console.error("Failed to complete production:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'An error occurred while completing the order.' });
        } finally {
            setWoToComplete(null);
        }
    };


    return (
        <>
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Active Work Orders</CardTitle><Loader2 className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.activeWos}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Completed Today</CardTitle><CheckCircle className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.completedToday}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Units in Production</CardTitle><Package className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.unitsInProduction.toLocaleString()}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Pending QC</CardTitle><Layers className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.pendingQc}</div></CardContent></Card>
                </div>

                {inProgressWos.length > 0 ? (
                    inProgressWos.map(wo => (
                        <Card key={wo.id}>
                            <CardHeader>
                                <div className="flex justify-between items-start">
                                    <div>
                                        <CardTitle className="flex items-center gap-3">
                                            <Badge className={getStatusBadgeVariant(wo.status)}>{wo.status}</Badge>
                                            <span>{wo.productName} ({wo.workOrderId})</span>
                                        </CardTitle>
                                        <CardDescription>
                                            Start Date: {format(new Date(wo.startDate), 'MMM dd, yyyy')} | 
                                            Target: {wo.quantityToProduce.toLocaleString()} units | 
                                            Est. Completion: {format(new Date(wo.completionDate), 'MMM dd, yyyy')}
                                        </CardDescription>
                                    </div>
                                     <Button 
                                        onClick={() => setWoToComplete(wo)} 
                                        disabled={!wo.allMaterialsAvailable}
                                        variant={wo.allMaterialsAvailable ? "default" : "secondary"}
                                        >
                                        <CheckCircle className="mr-2 h-4 w-4" />
                                        Complete Production
                                    </Button>
                                </div>
                                <div className="pt-4">
                                    <Label className="text-sm">Overall Progress</Label>
                                    <Progress value={35} className="mt-1" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                 <h4 className="font-semibold mb-2">Required Materials</h4>
                                 <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Component</TableHead>
                                            <TableHead>Required</TableHead>
                                            <TableHead>Available</TableHead>
                                            <TableHead>Status</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {wo.components.map(comp => (
                                            <TableRow key={comp.id}>
                                                <TableCell>{comp.itemName}</TableCell>
                                                <TableCell>{comp.requiredQuantity.toLocaleString()}</TableCell>
                                                <TableCell>{comp.stockAvailable.toLocaleString()}</TableCell>
                                                <TableCell>
                                                    <Badge variant={comp.hasEnoughStock ? 'secondary' : 'destructive'} className={comp.hasEnoughStock ? 'bg-green-100 text-green-800' : ''}>
                                                        {comp.hasEnoughStock ? 'Available' : 'Shortage'}
                                                    </Badge>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                 </Table>
                            </CardContent>
                        </Card>
                    ))
                ) : (
                    <Card className="flex flex-col items-center justify-center text-center p-10 min-h-[400px]">
                        <CardHeader>
                            <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                                <Factory className="h-12 w-12 text-muted-foreground" />
                            </div>
                            <CardTitle className="mt-4">No Active Production</CardTitle>
                            <CardDescription>There are currently no work orders in progress.</CardDescription>
                        </CardHeader>
                    </Card>
                )}
            </div>

             <AlertDialog open={!!woToComplete} onOpenChange={(open) => !open && setWoToComplete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirm Production Completion</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will mark Work Order <span className="font-semibold">{woToComplete?.workOrderId}</span> as complete. 
                            This action will consume the raw materials and add the finished goods to your inventory. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleCompleteProduction}>Confirm & Complete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
