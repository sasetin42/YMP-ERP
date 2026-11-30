
'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { FileText, Calculator, Download, ListOrdered } from "lucide-react";
import Link from "next/link";
import { Separator } from "@/components/ui/separator";
import { useState, useMemo } from "react";
import { useCollection } from "@/lib/firestore";
import type { PayrollRun } from "@/lib/payrollData";
import { format, parseISO } from 'date-fns';
import { useToast } from "@/hooks/use-toast";
import jsPDF from "jspdf";
import "jspdf-autotable";
import { formatCurrency } from "@/lib/utils";

type BirFormType = '1601c' | '2316' | '1604c';

export function BirComplianceTab() {
    const [selectedForm, setSelectedForm] = useState<BirFormType>('1601c');
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
    const [selectedMonth, setSelectedMonth] = useState((new Date().getMonth() + 1).toString());
    const { data: payrollHistory } = useCollection<PayrollRun>('payrollHistory');
    const { toast } = useToast();

    const availableYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        return Array.from({ length: 5 }, (_, i) => (currentYear - i).toString());
    }, []);

    const months = useMemo(() => [
        { value: '1', label: 'January' }, { value: '2', label: 'February' }, { value: '3', label: 'March' },
        { value: '4', label: 'April' }, { value: '5', label: 'May' }, { value: '6', label: 'June' },
        { value: '7', label: 'July' }, { value: '8', label: 'August' }, { value: '9', label: 'September' },
        { value: '10', label: 'October' }, { value: '11', label: 'November' }, { value: '12', label: 'December' }
    ], []);

    const handleGenerateReport = () => {
        const relevantPayslips = (payrollHistory || []).flatMap(run => {
            const runDate = parseISO(run.runDate);
            if (selectedForm === '1601c') { // Monthly
                return format(runDate, 'yyyy-M') === `${selectedYear}-${selectedMonth}` ? run.payslips : [];
            } else { // Annual
                return format(runDate, 'yyyy') === selectedYear ? run.payslips : [];
            }
        });

        if (relevantPayslips.length === 0) {
            toast({
                variant: 'destructive',
                title: 'No Data Found',
                description: `No payroll data found for the selected period.`
            });
            return;
        }

        const doc = new jsPDF();
        let title = '';
        let period = '';
        let headers: string[] = [];
        let body: (string | number)[][] = [];
        let finalY = 0;

        doc.setFontSize(18);
        doc.text("BIR Compliance Report", 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);

        if (selectedForm === '1601c') {
            title = 'BIR Form 1601-C Data (Monthly)';
            period = `${months.find(m => m.value === selectedMonth)?.label} ${selectedYear}`;
            headers = ['Employee Name', 'TIN', 'Taxable Income', 'Withholding Tax'];
            
            const employeeData = new Map<string, { taxable: number, tax: number }>();
            relevantPayslips.forEach(p => {
                const current = employeeData.get(p.employeeName) || { taxable: 0, tax: 0 };
                current.taxable += p.basePay;
                current.tax += p.withholdingTax;
                employeeData.set(p.employeeName, current);
            });
            
            body = Array.from(employeeData.entries()).map(([name, data]) => [name, 'N/A', formatCurrency(data.taxable), formatCurrency(data.tax)]);
            const totalTax = Array.from(employeeData.values()).reduce((sum, data) => sum + data.tax, 0);
            
            doc.text(`${title} - ${period}`, 14, 30);
            (doc as any).autoTable({
                startY: 40, head: [headers], body,
                foot: [['', '', 'Total Tax Withheld:', formatCurrency(totalTax)]],
                footStyles: { fontStyle: 'bold' }
            });

        } else if (selectedForm === '1604c') {
            title = 'BIR Form 1604-C Data (Annual)';
            period = `Year ${selectedYear}`;
            headers = ['Employee Name', 'Gross Comp.', 'Non-Taxable', 'Taxable Comp.', 'Tax Withheld'];
            
            const employeeData = new Map<string, { gross: number, tax: number }>();
            relevantPayslips.forEach(p => {
                const current = employeeData.get(p.employeeName) || { gross: 0, tax: 0 };
                current.gross += p.grossPay;
                current.tax += p.withholdingTax;
                employeeData.set(p.employeeName, current);
            });
            
            body = Array.from(employeeData.entries()).map(([name, data]) => [name, formatCurrency(data.gross), formatCurrency(0), formatCurrency(data.gross), formatCurrency(data.tax)]);
            const totalTax = Array.from(employeeData.values()).reduce((sum, data) => sum + data.tax, 0);

            doc.text(`${title} - ${period}`, 14, 30);
            (doc as any).autoTable({
                startY: 40, head: [headers], body,
                foot: [['', '', '', 'Total Tax Withheld:', formatCurrency(totalTax)]],
                footStyles: { fontStyle: 'bold' }
            });
        }

        doc.save(`BIR_Report_${selectedForm}_${period.replace(' ', '_')}.pdf`);
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>BIR Compliance Tools</CardTitle>
                    <CardDescription>
                        Access tools and generate reports required for BIR compliance.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-8">
                    <div className="grid md:grid-cols-2 gap-6">
                        <Card className="flex flex-col">
                            <CardHeader>
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-muted rounded-md">
                                        <ListOrdered className="h-6 w-6 text-primary" />
                                    </div>
                                    <CardTitle className="text-lg">Employee Alphalist</CardTitle>
                                </div>
                            </CardHeader>
                            <CardContent className="flex-grow">
                                <p className="text-sm text-muted-foreground">
                                    Generate a comprehensive list of all employees, including their TIN and other relevant information required for BIR submissions.
                                </p>
                            </CardContent>
                            <CardFooter>
                                <Button asChild>
                                    <Link href="/dashboard/alphalist">Go to Alphalist</Link>
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card className="flex flex-col">
                            <CardHeader>
                                <div className="flex items-center gap-3">
                                     <div className="p-3 bg-muted rounded-md">
                                        <Calculator className="h-6 w-6 text-primary" />
                                    </div>
                                    <CardTitle className="text-lg">Tax Calculation Verification</CardTitle>
                                </div>
                            </CardHeader>
                            <CardContent className="flex-grow">
                                <p className="text-sm text-muted-foreground">
                                    Use our AI-powered tool to verify the accuracy of withholding tax calculations based on the latest BIR tax tables.
                                </p>
                            </CardContent>
                            <CardFooter>
                                <Button asChild>
                                    <Link href="/dashboard/tax-verification">Verify Tax Calculations</Link>
                                </Button>
                            </CardFooter>
                        </Card>
                    </div>

                    <Separator />

                    <div>
                        <h3 className="text-xl font-semibold mb-4">BIR Form Generation</h3>
                        <div className="p-6 border rounded-lg space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                                <div className="space-y-2">
                                    <Label htmlFor="bir-form">Select Form</Label>
                                    <Select value={selectedForm} onValueChange={(v: any) => setSelectedForm(v)}>
                                        <SelectTrigger id="bir-form">
                                            <SelectValue placeholder="Select a BIR form to generate" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="1601c">BIR Form 1601-C (Monthly)</SelectItem>
                                            <SelectItem value="2316" disabled>BIR Form 2316 (Annual - Coming Soon)</SelectItem>
                                            <SelectItem value="1604c">BIR Form 1604-C (Annual)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="year">Taxable Year</Label>
                                    <Select value={selectedYear} onValueChange={setSelectedYear}>
                                        <SelectTrigger id="year"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                {selectedForm === '1601c' && (
                                    <div className="space-y-2">
                                        <Label htmlFor="month">Month</Label>
                                        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                                            <SelectTrigger id="month"><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {months.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>
                            <Button onClick={handleGenerateReport}>
                                <Download className="mr-2 h-4 w-4" />
                                Generate Report
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
