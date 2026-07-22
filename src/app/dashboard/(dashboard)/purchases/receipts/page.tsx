
'use client';

import { GoodsReceiptTab } from "@/components/procurement/goods-receipt-tab";
import { useCollection } from "@/lib/firestore";
import { Toaster } from "@/components/ui/toaster";

export default function GoodsReceiptsPage() {
    const { data: goodsReceipts, loading: loadingReceipts } = useCollection<any>('goodsReceipts');
    const { data: purchaseOrders, loading: loadingPOs } = useCollection<any>('purchaseOrders');
    const { data: chartOfAccounts, loading: loadingAccounts } = useCollection<any>('accounts');

    return (
        <>
            <GoodsReceiptTab 
                goodsReceipts={goodsReceipts || []}
                purchaseOrders={purchaseOrders || []}
                chartOfAccounts={chartOfAccounts || []}
            />
            <Toaster />
        </>
    )
}
