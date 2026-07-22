

export interface InventoryItem {
    id: string;
    code: string;
    name: string;
    description: string;
    category: string;
    uom: string; // Unit of Measurement
    quantity: number;
    unitCost: number;
    sellingPrice: number;
    reorderLevel: number;
    expiryTracking: boolean;
    image?: string;
    partNumber?: string;
    incomeAccountId?: string;
    expenseAccountId?: string;
}

export interface Category {
    id: string;
    name: string;
}

export interface StockMovement {
    id: string;
    itemId: string;
    type: 'In' | 'Out' | 'Transfer' | 'Adjustment';
    quantity: number;
    date: string; // YYYY-MM-DD
    reference: string;
    warehouseName?: string;
    batch?: string;
    expiry?: string;
    notes?: string;
}

export interface FixedAsset {
    id: string;
    assetId: string;
    name: string;
    category: string;
    purchaseDate: string;
    purchaseCost: number;
    depreciationMethod: 'Straight-line' | 'Double declining balance' | 'Units of production' | 'Sum of years digits' | 'None';
    usefulLife: number; // in years
    salvageValue: number;
    status: 'In Use' | 'In Storage' | 'Under Maintenance' | 'Disposed';
    currentOwnerId?: string; // Employee ID
    departmentId?: string;
    image?: string;
}
    
export interface AssetTransfer {
    id: string;
    transferId: string;
    assetId: string;
    assetName: string;
    transferDate: string; // YYYY-MM-DD
    fromDepartmentId: string;
    fromDepartmentName: string;
    toDepartmentId: string;
    toDepartmentName: string;
    transferredByEmployeeId: string;
    transferredByEmployeeName: string;
    transferredToEmployeeId?: string;
    transferredToEmployeeName?: string;
    notes?: string;
    status: 'Pending' | 'Completed';
}

export interface AssetMaintenance {
    id: string;
    assetId: string; // Firestore ID of the asset
    assetName: string; // Denormalized name for display
    maintenanceId: string; // Human-readable ID like MAINT-2024-001
    maintenanceDate: string; // YYYY-MM-DD
    maintenanceType: 'Preventive' | 'Corrective' | 'Upgrade' | 'Inspection';
    details: string;
    cost: number;
    performedBy: string; // Can be an employee name or external vendor
    nextDueDate?: string; // YYYY-MM-DD
    status: 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
}

export interface BomComponent {
    id: number; // Unique within the BOM, e.g., timestamp
    itemId: string; // Firestore ID of the inventory item
    itemName: string;
    quantity: number;
    uom: string;
}

export interface BillOfMaterials {
    id: string; // Firestore document ID
    bomId: string; // Human-readable ID, e.g., BOM-001
    productName: string;
    productId: string; // Firestore ID of the finished product
    description?: string;
    components: BomComponent[];
    totalCost: number;
    createdAt: string; // ISO date string
    status: 'Active' | 'Archived';
}

export interface WorkOrder {
    id: string; // Firestore document ID
    workOrderId: string; // Human-readable ID, e.g., WO-2024-001
    bomId: string;
    productId: string;
    productName: string;
    quantityToProduce: number;
    startDate: string; // YYYY-MM-DD
    completionDate: string; // YYYY-MM-DD (Expected)
    status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
    notes?: string;
    totalMaterialCost: number;
}

export interface QualityControlInspection {
    id: string; // Firestore document ID
    inspectionId: string; // Human-readable ID, e.g., QC-2024-001
    workOrderId: string;
    productId: string;
    productName: string;
    inspectionDate: string; // YYYY-MM-DD
    inspectorName: string;
    quantityInspected: number;
    quantityPassed: number;
    quantityFailed: number;
    status: 'Pending' | 'Passed' | 'Failed' | 'Passed with Remarks';
    notes?: string;
}
