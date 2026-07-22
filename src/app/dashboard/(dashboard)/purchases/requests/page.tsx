
'use client';

import { PurchaseRequestTab } from "@/components/procurement/purchase-request-tab";
import type { PurchaseRequest } from "@/lib/data";
import { useCollection } from "@/lib/firestore";
import { Toaster } from "@/components/ui/toaster";

export default function PurchaseRequestsPage() {
    const { data: purchaseRequests } = useCollection<PurchaseRequest>('purchaseRequests');
    return (
        <>
            <PurchaseRequestTab
                purchaseRequests={purchaseRequests || []}
            />
            <Toaster />
        </>
    )
}
