
'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { FileText, Download, User, Building, Banknote, Calendar } from "lucide-react";
import { useCollection } from '@/lib/firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { format, parseISO } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

type ReportType = 'sss' | 'philhealth' | 'pagibig';

interface ReportData {
    employeeId: string;
    employeeName: string;
    contribution: number;
}

export function GovernmentReportsTab() {
    const { data: employees } = useCollection<any>('employees');
    const { data: payrollHistory } = useCollection<any>('payrollHistory');
    const { toast } = useToast();

    const [reportType, setReportType] = useState<ReportType>('sss');
    const [year, setYear] = useState(new Date().getFullYear().toString());
    const [month, setMonth] = useState((new Date().getMonth() + 1).toString());
    const [generatedReport, setGeneratedReport] = useState<ReportData[] | null>(null);

    const availableYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        return Array.from({ length: 5 }, (_, i) => (currentYear - i).toString());
    }, []);

    const months = [
        { value: '1', label: 'January' }, { value: '2', label: 'February' }, { value: '3', label: 'March' },
        { value: '4', label: 'April' }, { value: '5', label: 'May' }, { value: '6', label: 'June' },
        { value: '7', label: 'July' }, { value: '8', label: 'August' }, { value: '9', label: 'September' },
        { value: '10', label: 'October' }, { value: '11', label: 'November' }, { value: '12', label: 'December' }
    ];

    const handleGenerateReport = () => {
        const targetMonth = `${year}-${String(month).padStart(2, '0')}`;
        
        const relevantPayslips = (payrollHistory || []).flatMap(run => 
            run.payslips.filter((p: any) => format(parseISO(run.runDate), 'yyyy-MM') === targetMonth)
        );

        if (relevantPayslips.length === 0) {
            toast({
                variant: 'destructive',
                title: 'No Data Found',
                description: `No payroll data found for ${months.find(m => m.value === month)?.label} ${year}.`
            });
            setGeneratedReport([]);
            return;
        }

        const reportMap = new Map<string, number>();

        relevantPayslips.forEach((p: any) => {
            let contribution = 0;
            if (reportType === 'sss') contribution = p.sssContribution;
            else if (reportType === 'philhealth') contribution = p.philhealthContribution;
            else if (reportType === 'pagibig') contribution = p.pagibigContribution;
            
            reportMap.set(p.employeeId, (reportMap.get(p.employeeId) || 0) + contribution);
        });
        
        const report: ReportData[] = Array.from(reportMap.entries()).map(([employeeId, contribution]) => {
            const employee = (employees || []).find(e => e.employeeId === employeeId);
            return {
                employeeId,
                employeeName: employee?.name || 'Unknown Employee',
                contribution
            };
        });
        
        setGeneratedReport(report.sort((a,b) => a.employeeName.localeCompare(b.employeeName)));
    };
    
    const totalContribution = useMemo(() => {
        if (!generatedReport) return 0;
        return generatedReport.reduce((sum, item) => sum + item.contribution, 0);
    }, [generatedReport]);
    
    const reportTitle = useMemo(() => {
        switch(reportType) {
            case 'sss': return 'SSS Contribution Report';
            case 'philhealth': return 'PhilHealth Contribution Report';
            case 'pagibig': return 'Pag-IBIG Contribution Report';
        }
    }, [reportType]);
    
     const handleDownload = () => {
        if (!generatedReport || generatedReport.length === 0) {
            toast({ variant: 'destructive', title: 'No report to download.' });
            return;
        }

        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.text(reportTitle, 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(`For Period: ${months.find(m => m.value === month)?.label} ${year}`, 14, 30);

        (doc as any).autoTable({
            startY: 40,
            head: [['Employee ID', 'Employee Name', 'Contribution Amount']],
            body: generatedReport.map(item => [
                item.employeeId,
                item.employeeName,
                `₱${item.contribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
            ]),
            foot: [['', 'Total Contribution', `₱${totalContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}`]],
            theme: 'striped',
            headStyles: { fillColor: [37, 99, 235] },
            footStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
            columnStyles: { 2: { halign: 'right' } }
        });

        doc.save(`${reportTitle.replace(/ /g, '_')}_${year}_${month}.pdf`);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Government Remittance Reports</CardTitle>
                <CardDescription>
                    Generate monthly contribution reports for SSS, PhilHealth, and Pag-IBIG based on processed payroll data.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="p-4 mb-6 border rounded-lg bg-muted/50 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                        <div className="space-y-2">
                            <Label>Agency</Label>
                            <Select value={reportType} onValueChange={(v: any) => setReportType(v)}>
                                <SelectTrigger><SelectValue/></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="sss">SSS</SelectItem>
                                    <SelectItem value="philhealth">PhilHealth</SelectItem>
                                    <SelectItem value="pagibig">Pag-IBIG</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label>Year</Label>
                             <Select value={year} onValueChange={setYear}>
                                <SelectTrigger><SelectValue/></SelectTrigger>
                                <SelectContent>
                                    {availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label>Month</Label>
                             <Select value={month} onValueChange={setMonth}>
                                <SelectTrigger><SelectValue/></SelectTrigger>
                                <SelectContent>
                                    {months.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <Button onClick={handleGenerateReport} className="w-full">
                            Generate Report
                        </Button>
                    </div>
                </div>

                {generatedReport ? (
                    <div>
                         <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-semibold">{reportTitle} for {months.find(m => m.value === month)?.label} {year}</h3>
                            <Button variant="outline" onClick={handleDownload} disabled={generatedReport.length === 0}>
                                <Download className="mr-2 h-4 w-4"/> Download PDF
                            </Button>
                        </div>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Employee ID</TableHead>
                                    <TableHead>Employee Name</TableHead>
                                    <TableHead className="text-right">Contribution</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {generatedReport.length > 0 ? (
                                    generatedReport.map(item => (
                                        <TableRow key={item.employeeId}>
                                            <TableCell>{item.employeeId}</TableCell>
                                            <TableCell className="font-medium">{item.employeeName}</TableCell>
                                            <TableCell className="text-right">₱{item.contribution.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={3} className="h-24 text-center">No data for this period.</TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                         <div className="flex justify-end mt-4 pt-4 border-t">
                            <div className="text-lg font-bold">
                                Total Contribution: ₱{totalContribution.toLocaleString('en-US', {minimumFractionDigits: 2})}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="text-center text-muted-foreground py-16">
                        <p>Select your report criteria and click "Generate Report" to view data.</p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
