
'use client';

import { PurchaseOrderTab } from "@/components/procurement/purchase-order-tab";
import { PurchaseOrderTemplateTab } from "@/components/procurement/purchase-order-template-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCollection } from "@/lib/firestore";
import { useState, useEffect } from "react";
import type { Client } from "@/components/customer-tab";
import { PurchaseSettingsTab } from "@/components/procurement/purchase-settings-tab";

export default function PurchaseOrdersPage() {
    const { data: allClients } = useCollection<Client>('clients');
    const [suppliers, setSuppliers] = useState<Client[]>([]);

    useEffect(() => {
        if (allClients) {
            setSuppliers(allClients.filter(c => c.role === 'Partner' || c.role === 'Supplier'));
        }
    }, [allClients]);
    
    return (
        <Tabs defaultValue="orders">
            <TabsList className="mb-4">
                <TabsTrigger value="orders">Purchase Orders</TabsTrigger>
                <TabsTrigger value="templates">Purchase Order Template</TabsTrigger>
                <TabsTrigger value="settings">Purchase Settings</TabsTrigger>
            </TabsList>
            <TabsContent value="orders">
                <PurchaseOrderTab vendors={suppliers} />
            </TabsContent>
            <TabsContent value="templates">
                <PurchaseOrderTemplateTab/>
            </TabsContent>
            <TabsContent value="settings">
                <PurchaseSettingsTab />
            </TabsContent>
        </Tabs>
    )
}
