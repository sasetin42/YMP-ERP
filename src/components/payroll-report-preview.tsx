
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
import { Button } from "./ui/button";
import { FileText } from "lucide-react";
import { format, isWithinInterval, parseISO } from 'date-fns';
import { useToast } from "@/hooks/use-toast";

type ReportType = 'payrollSummary' | 'bankAdvice' | 'statutory';

interface PayrollReportPreviewProps {
    reportType: ReportType;
    dateRange?: DateRange;
    payrollHistory: any[];
}

interface ReportData {
    title: string;
    headers: string[];
    body: any[][];
    totals: { label: string; value: string }[];
    columnStyles?: Record<number, { halign: string } | undefined>;
}

export function PayrollReportPreview({ reportType, dateRange, payrollHistory }: PayrollReportPreviewProps) {
    const { toast } = useToast();

    const reportData = useMemo<ReportData>(() => {
        const runsToInclude = payrollHistory.filter(run => {
            if (!dateRange?.from || !dateRange?.to) return true;
            const runDate = parseISO(run.runDate);
            return isWithinInterval(runDate, { start: dateRange.from, end: dateRange.to });
        });

        const payslips = runsToInclude.flatMap((run: any) => run.payslips);
        
        switch (reportType) {
            case 'payrollSummary':
                return {
                    title: 'Payroll Summary',
                    headers: ['Payrun ID', 'Pay Period', 'Run Date', 'Total Payout'],
                    body: runsToInclude.map(run => [
                        run.id,
                        run.period,
                        run.runDate,
                        `₱${run.totalPayout.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                    ]),
                    totals: [],
                    columnStyles: { 3: { halign: 'right' } }
                };

            case 'bankAdvice':
                 const bankAdviceBody = payslips.map((p: any) => [
                    p.employeeId,
                    p.employeeName,
                    `₱${p.netPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                ]);
                const totalNetPay = payslips.reduce((sum: number, p: any) => sum + p.netPay, 0);
                return {
                    title: 'Bank Advice Report',
                    headers: ['Employee ID', 'Employee Name', 'Net Pay'],
                    body: bankAdviceBody,
                    totals: [
                        { label: 'Total Net Pay', value: `₱${totalNetPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}` }
                    ],
                    columnStyles: { 2: { halign: 'right' } }
                };

            case 'statutory':
                let totalSss = 0, totalPhilhealth = 0, totalPagibig = 0;
                const statutoryBody = payslips.map((p: any) => {
                    totalSss += p.sssContribution;
                    totalPhilhealth += p.philhealthContribution;
                    totalPagibig += p.pagibigContribution;
                    return [
                        p.employeeId,
                        p.employeeName,
                        `₱${p.sssContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                        `₱${p.philhealthContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                        `₱${p.pagibigContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                    ];
                });
                return {
                    title: 'Statutory Contributions Report',
                    headers: ['Employee ID', 'Employee Name', 'SSS', 'PhilHealth', 'Pag-IBIG'],
                    body: statutoryBody,
                    totals: [
                        { label: 'Total SSS', value: `₱${totalSss.toLocaleString('en-US', { minimumFractionDigits: 2 })}`},
                        { label: 'Total PhilHealth', value: `₱${totalPhilhealth.toLocaleString('en-US', { minimumFractionDigits: 2 })}`},
                        { label: 'Total Pag-IBIG', value: `₱${totalPagibig.toLocaleString('en-US', { minimumFractionDigits: 2 })}`},
                    ],
                     columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
                };
            default:
                return {
                    title: 'Unknown Report',
                    headers: [],
                    body: [],
                    totals: []
                };
        }
    }, [reportType, dateRange, payrollHistory]);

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
        if (dateRange?.from && dateRange?.to) {
            doc.text(`For Period: ${format(dateRange.from, 'PPP')} - ${format(dateRange.to, 'PPP')}`, 14, 30);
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
                                {reportData.totals.length > 0 && reportData.totals.map((total, index) => (
                                    <TableRow key={`total-${index}`} className="bg-muted hover:bg-muted font-bold">
                                        <TableCell colSpan={reportData.headers.length - 1} className="text-right">{total.label}</TableCell>
                                        <TableCell className="text-right">{total.value}</TableCell>
                                    </TableRow>
                                ))}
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
