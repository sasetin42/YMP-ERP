
'use client';

import { useState, useMemo } from 'react';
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
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection } from '@/lib/firestore';
import { type Employee } from '@/hooks/useEmployeeForm';
import { Download, Printer, Search } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';

export default function AlphalistPage() {
    const { data: employees, loading } = useCollection<Employee>('employees');
    const { data: departments } = useCollection<any>('departments');

    const [searchTerm, setSearchTerm] = useState('');
    const [filterDepartment, setFilterDepartment] = useState('all');

    const filteredEmployees = useMemo(() => {
        return (employees || []).filter(emp => {
            const searchMatch = emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                (emp.employeeId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                                emp.email.toLowerCase().includes(searchTerm.toLowerCase());
            const departmentMatch = filterDepartment === 'all' || emp.departmentId === filterDepartment;
            return searchMatch && departmentMatch;
        }).sort((a, b) => (a.employeeId || '').localeCompare(b.employeeId || ''));
    }, [employees, searchTerm, filterDepartment]);
    
    const handlePrint = () => {
        window.print();
    }
    
    const handleExport = () => {
        const headers = [
            "Employee ID", "Name", "Department", "Designation", "Date Hired", "Email", "Phone", "TIN", "SSS", "PhilHealth", "Pag-IBIG", "Salary", "Salary Type", "Status", "DOB", "Gender", "Marital Status", "Address", "Emergency Contact", "Emergency Phone", "Bank Name", "Account Holder", "Account Number", "Account Type", "Employment Type"
        ];
        const csvContent = [
            headers.join(','),
            ...filteredEmployees.map(emp => [
                emp.employeeId || '',
                `"${emp.name || ''}"`,
                emp.department || '',
                emp.designation || '',
                emp.dateOfJoining ? format(new Date(emp.dateOfJoining), 'yyyy-MM-dd') : '',
                emp.email || '',
                emp.phone || '',
                emp.tin || '',
                emp.sss || '',
                emp.philhealth || '',
                emp.pagibig || '',
                emp.salary || 0,
                emp.salaryType || '',
                emp.status || '',
                emp.dob || '',
                emp.gender || '',
                emp.maritalStatus || '',
                `"${emp.address || ''}"`,
                `"${emp.emergencyContactName || ''}"`,
                emp.emergencyContactPhone || '',
                emp.bankName || '',
                `"${emp.accountHolderName || ''}"`,
                emp.accountNumber || '',
                emp.accountType || '',
                emp.employmentType || ''
            ].join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        if (link.href) {
            URL.revokeObjectURL(link.href);
        }
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.setAttribute('download', `employee_alphalist_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    return (
        <>
        <style jsx global>{`
            @media print {
                @page {
                    size: landscape;
                    margin: 0.5in;
                }
                body {
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }
                .no-print {
                    display: none !important;
                }
                .printable-area {
                    width: 100%;
                    position: absolute;
                    left: 0;
                    top: 0;
                }
                .printable-area .card {
                    box-shadow: none !important;
                    border: none !important;
                }
                .print-only {
                    display: block !important;
                }
                thead {
                    display: table-header-group !important;
                }
                tbody tr {
                    page-break-inside: avoid !important;
                }
                tbody tr:nth-child(7n) {
                    page-break-after: always !important;
                }
                .table-cell-padding {
                    padding-top: 0.5rem;
                    padding-bottom: 0.5rem;
                }
            }
        `}</style>
        <div className="printable-area">
            <Card>
                <CardHeader className="no-print">
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div>
                            <CardTitle>Employee Alphalist</CardTitle>
                            <CardDescription>A comprehensive list of all employee records and information.</CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" onClick={handlePrint}><Printer className="mr-2 h-4 w-4"/> Print Preview</Button>
                            <Button variant="outline" onClick={handleExport}><Download className="mr-2 h-4 w-4"/> Export</Button>
                        </div>
                    </div>
                    <div className="flex flex-col md:flex-row items-center gap-2 pt-4">
                        <div className="relative flex-1 w-full">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search employees..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <Select value={filterDepartment} onValueChange={setFilterDepartment}>
                            <SelectTrigger className="w-full md:w-[240px]">
                                <SelectValue placeholder="All Departments" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Departments</SelectItem>
                                {(departments || []).map(dept => <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="print-only mb-4 hidden flex justify-between items-center">
                        <h1 className="text-xl font-bold">Employee Alphalist</h1>
                        <p className="text-sm">As of: {format(new Date(), 'MMMM dd, yyyy')}</p>
                    </div>
                    <div className="w-full overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="whitespace-nowrap min-w-[250px] table-cell-padding">Employee Details</TableHead>
                                    <TableHead className="whitespace-nowrap min-w-[200px] table-cell-padding">Position</TableHead>
                                    <TableHead className="whitespace-nowrap min-w-[200px] table-cell-padding">Statutory Numbers</TableHead>
                                    <TableHead className="text-right whitespace-nowrap table-cell-padding">Salary</TableHead>
                                    <TableHead className="whitespace-nowrap table-cell-padding">TIN</TableHead>
                                    <TableHead className="whitespace-nowrap table-cell-padding">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={13} className="h-24 text-center">Loading data...</TableCell></TableRow>
                                ) : filteredEmployees.map(emp => (
                                    <TableRow key={emp.id}>
                                        <TableCell className="font-medium whitespace-nowrap table-cell-padding">
                                            <div className="flex items-center gap-3">
                                                <Avatar>
                                                    <AvatarImage src={emp.profilePicture} alt={emp.name} data-ai-hint="person face" />
                                                    <AvatarFallback>{emp.name.split(' ').map((n: string)=>n[0]).join('')}</AvatarFallback>
                                                </Avatar>
                                                <div>
                                                    <div className="font-bold">{emp.name}</div>
                                                    <div className="text-muted-foreground flex items-center gap-2" style={{ fontSize: '10px', lineHeight: '13px' }}>
                                                        <span>{emp.employeeId}</span>
                                                        <Separator orientation="vertical" className="h-3" />
                                                        <span>Emp. No. {emp.empNo || 'N/A'}</span>
                                                    </div>
                                                    <div className="text-muted-foreground" style={{ fontSize: '10px', lineHeight: '13px' }}>{emp.email}</div>
                                                    <div className="text-muted-foreground" style={{ fontSize: '10px', lineHeight: '13px' }}>{emp.phone}</div>
                                                    <div className="text-muted-foreground mt-1" style={{ fontSize: '10px', lineHeight: '13px' }}><span className="font-semibold">Date Hired:</span> {emp.dateOfJoining ? format(new Date(emp.dateOfJoining), 'MMM dd, yyyy') : 'N/A'}</div>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap table-cell-padding">
                                            <div>{emp.designation}</div>
                                            <div className="text-sm text-muted-foreground">{emp.department}</div>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-xs table-cell-padding">
                                            <div><span className="font-semibold">SSS:</span> {emp.sss}</div>
                                            <div><span className="font-semibold">PhilHealth:</span> {emp.philhealth}</div>
                                            <div><span className="font-semibold">Pag-IBIG:</span> {emp.pagibig}</div>
                                        </TableCell>
                                        <TableCell className="text-right whitespace-nowrap table-cell-padding">
                                            <div>{emp.salary ? `₱${emp.salary.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'N/A'}</div>
                                            <div className="text-xs text-muted-foreground">{emp.salaryType || 'N/A'}</div>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap table-cell-padding">{emp.tin}</TableCell>
                                        <TableCell className="whitespace-nowrap table-cell-padding">
                                            <Badge variant={emp.status === "Active" ? "secondary" : "outline"} className={emp.status === 'Active' ? 'bg-green-100 text-green-800' : ''}>
                                                {emp.status}
                                            </Badge>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
        </>
    );
}
