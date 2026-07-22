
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
import { Printer, TrendingDown } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection } from '@/lib/firestore';
import type { FixedAsset } from '@/lib/inventoryData';
import { format } from 'date-fns';

export default function DepreciationPage() {
    const { data: assets, loading } = useCollection<FixedAsset>('fixedAssets');
    const [reportYear, setReportYear] = useState(new Date().getFullYear().toString());

    const depreciationData = useMemo(() => {
        const year = parseInt(reportYear, 10);
        return (assets || [])
            .filter(asset => asset.depreciationMethod === 'Straight-line' && new Date(asset.purchaseDate).getFullYear() <= year)
            .map(asset => {
                const purchaseDate = new Date(asset.purchaseDate);
                const yearsOwned = year - purchaseDate.getFullYear() + 1;
                const annualDepreciation = (asset.purchaseCost - asset.salvageValue) / asset.usefulLife;
                const accumulatedDepreciation = Math.min(annualDepreciation * yearsOwned, asset.purchaseCost - asset.salvageValue);
                const bookValue = Math.max(asset.purchaseCost - accumulatedDepreciation, asset.salvageValue);

                return {
                    ...asset,
                    annualDepreciation,
                    accumulatedDepreciation,
                    bookValue
                };
            }).sort((a,b) => a.assetId.localeCompare(b.assetId));
    }, [assets, reportYear]);

    const availableYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        const years = [];
        for (let i = currentYear; i >= currentYear - 10; i--) {
            years.push(i.toString());
        }
        return years;
    }, []);

    const handlePrint = () => {
        window.print();
    };

    return (
        <div className="space-y-6 printable-area">
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex items-center gap-3">
                            <TrendingDown className="h-8 w-8 text-primary" />
                            <div>
                                <CardTitle>Depreciation Schedule</CardTitle>
                                <CardDescription>
                                    View the calculated depreciation for all fixed assets for the selected year.
                                </CardDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 w-full md:w-auto no-print">
                            <Select value={reportYear} onValueChange={setReportYear}>
                                <SelectTrigger className="w-full sm:w-[180px]">
                                    <SelectValue placeholder="Select Year" />
                                </SelectTrigger>
                                <SelectContent>
                                    {availableYears.map(year => (
                                        <SelectItem key={year} value={year}>{year}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button variant="outline" onClick={handlePrint}>
                                <Printer className="mr-2 h-4 w-4" /> Print
                            </Button>
                        </div>
                    </div>
                     <p className="text-sm text-muted-foreground pt-4 print-only">
                        Depreciation Report for Year: {reportYear}
                    </p>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Asset ID</TableHead>
                                <TableHead>Asset Name</TableHead>
                                <TableHead>Purchase Date</TableHead>
                                <TableHead className="text-right">Purchase Cost</TableHead>
                                <TableHead className="text-right">Useful Life</TableHead>
                                <TableHead className="text-right">Annual Depreciation</TableHead>
                                <TableHead className="text-right">Accumulated Depreciation</TableHead>
                                <TableHead className="text-right">Book Value ({reportYear})</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {depreciationData.length > 0 ? (
                                depreciationData.map(asset => (
                                    <TableRow key={asset.id}>
                                        <TableCell className="font-medium">{asset.assetId}</TableCell>
                                        <TableCell>{asset.name}</TableCell>
                                        <TableCell>{format(new Date(asset.purchaseDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell className="text-right">₱{asset.purchaseCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right">{asset.usefulLife} yrs</TableCell>
                                        <TableCell className="text-right">₱{asset.annualDepreciation.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right">₱{asset.accumulatedDepreciation.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right font-semibold">₱{asset.bookValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={8} className="h-24 text-center">
                                        {loading ? "Loading assets..." : "No depreciable assets found for the selected year."}
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
