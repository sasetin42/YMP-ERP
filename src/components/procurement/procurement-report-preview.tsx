
'use client';

import { useMemo } from "react";
import type { DateRange } from "react-day-picker";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "../ui/button";
import { FileText } from "lucide-react";
import { format, isWithinInterval, parseISO } from 'date-fns';
import { useToast } from "@/hooks/use-toast";
import type { PurchaseOrder } from "@/lib/data";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Legend } from 'recharts';

type ReportType = 'poSummary' | 'spendingBySupplier';

interface ProcurementReportPreviewProps {
    reportType: ReportType;
    dateRange?: DateRange;
    purchaseOrders: PurchaseOrder[];
}

interface ReportData {
    title: string;
    headers: string[];
    body: any[][];
    totals: { label: string; value: string }[];
    columnStyles?: Record<number, { halign: string } | undefined>;
    chartData?: { name: string; total: number }[];
}

export function ProcurementReportPreview({ reportType, dateRange, purchaseOrders }: ProcurementReportPreviewProps) {
    const { toast } = useToast();

    const reportData = useMemo<ReportData>(() => {
        const runsToInclude = (purchaseOrders || []).filter(run => {
            if (!dateRange?.from) return true;
            const runDate = parseISO(run.orderDate);
            return isWithinInterval(runDate, { start: dateRange.from, end: dateRange.to || dateRange.from });
        });

        switch (reportType) {
            case 'poSummary':
                return {
                    title: 'Purchase Order Summary',
                    headers: ['PO ID', 'Vendor', 'Order Date', 'Status', 'Total Amount'],
                    body: runsToInclude.map(run => [
                        run.id,
                        run.vendorName,
                        run.orderDate,
                        run.status,
                        `₱${run.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                    ]),
                    totals: [],
                    columnStyles: { 4: { halign: 'right' } }
                };

            case 'spendingBySupplier':
                const spending: {[key: string]: number} = {};
                runsToInclude.filter(po => po.status === 'Received').forEach(po => {
                    spending[po.vendorName] = (spending[po.vendorName] || 0) + po.totalAmount;
                });
                const spendingBody = Object.entries(spending).map(([name, total]) => [
                    name,
                    `₱${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                ]);
                const totalSpend = Object.values(spending).reduce((sum, val) => sum + val, 0);

                return {
                    title: 'Spending by Supplier',
                    headers: ['Supplier Name', 'Total Spend (Received Orders)'],
                    body: spendingBody,
                    chartData: Object.entries(spending).map(([name, total]) => ({name, total})),
                    totals: [
                        { label: 'Total Spending', value: `₱${totalSpend.toLocaleString('en-US', { minimumFractionDigits: 2 })}` }
                    ],
                    columnStyles: { 1: { halign: 'right' } }
                };
            default:
                return {
                    title: 'Unknown Report',
                    headers: [],
                    body: [],
                    totals: []
                };
        }
    }, [reportType, dateRange, purchaseOrders]);

    const handleDownloadPdf = () => {
        if (!reportData || reportData.body.length === 0) {
            toast({ variant: 'destructive', title: 'No Data', description: 'No data available to generate a report.' });
            return;
        }

        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.text(reportData.title, 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        if (dateRange?.from) {
            doc.text(`For Period: ${format(dateRange.from, 'PPP')} - ${format(dateRange.to || dateRange.from, 'PPP')}`, 14, 30);
        } else {
            doc.text(`As of ${format(new Date(), 'PPP')}`, 14, 30);
        }

        (doc as any).autoTable({
            startY: 40,
            head: [reportData.headers],
            body: reportData.body,
            theme: 'striped',
            headStyles: { fillColor: [37, 99, 235] },
            columnStyles: reportData.columnStyles,
            didDrawPage: (data: any) => {
                 if (reportData.totals.length > 0) {
                    const finalY = (data.cursor?.y || 0) + 5;
                    doc.setFontSize(10);
                    doc.setFont('helvetica', 'bold');
                    
                    let y = finalY;
                    reportData.totals.forEach(total => {
                        doc.text(total.label, 14, y);
                        doc.text(total.value, data.settings.margin.left + data.table.getWidth() - 14, y, { align: 'right' });
                        y += 6;
                    });
                 }
            }
        });

        doc.save(`${reportData.title.replace(/ /g, '_')}.pdf`);
    };

    return (
        <div className="p-4 h-full flex flex-col">
            <div className="flex justify-between items-center mb-4">
                <h3 className="font-semibold text-lg">{reportData.title}</h3>
                <Button variant="outline" size="sm" onClick={handleDownloadPdf}>
                    <FileText className="mr-2 h-4 w-4"/>
                    Download
                </Button>
            </div>
            <div className="flex-grow overflow-y-auto">
                {reportType === 'spendingBySupplier' && reportData.chartData && reportData.chartData.length > 0 && (
                    <div className="mb-8">
                         <ResponsiveContainer width="100%" height={300}>
                            <BarChart data={reportData.chartData} layout="vertical" margin={{ left: 100 }}>
                                <XAxis type="number" tickFormatter={(value) => `₱${Number(value) / 1000}k`} />
                                <YAxis type="category" dataKey="name" width={100} />
                                <Tooltip formatter={(value) => `₱${Number(value).toLocaleString()}`} />
                                <Legend />
                                <Bar dataKey="total" fill="hsl(var(--primary))" name="Total Spend" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}
                <Table>
                    <TableHeader>
                        <TableRow>
                            {reportData.headers.map(header => <TableHead key={header}>{header}</TableHead>)}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {reportData.body.length > 0 ? (
                            <>
                                {reportData.body.map((row, rowIndex) => (
                                    <TableRow key={rowIndex}>
                                        {row.map((cell, cellIndex) => (
                                            <TableCell key={cellIndex} className={reportData.columnStyles?.[cellIndex]?.halign === 'right' ? 'text-right' : ''}>{cell}</TableCell>
                                        ))}
                                    </TableRow>
                                ))}
                                {reportData.totals.length > 0 && (
                                    <TableRow className="bg-muted hover:bg-muted font-bold">
                                        <TableCell colSpan={reportData.headers.length - 1} className="text-right">{reportData.totals[0].label}</TableCell>
                                        <TableCell className="text-right">{reportData.totals[0].value}</TableCell>
                                    </TableRow>
                                )}
                            </>
                        ) : (
                            <TableRow>
                                <TableCell colSpan={reportData.headers.length} className="h-24 text-center">
                                    No data available for the selected period.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
