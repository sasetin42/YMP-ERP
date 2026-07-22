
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
import { useCollection } from '@/lib/firestore';
import { Clipboard, Search, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';

export default function EmployeesUidPage() {
    const { data: employees, loading } = useCollection<any>('employees');
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();

    const filteredEmployees = useMemo(() => {
        return (employees || []).filter(emp => 
            emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            emp.employeeId.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a, b) => (a.employeeId || '').localeCompare(b.employeeId || ''));
    }, [employees, searchTerm]);

    const handleCopyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        toast({
            description: (
                <div className="flex items-center gap-2">
                    <Check className="h-5 w-5 text-green-600" />
                    <span>ID copied to clipboard!</span>
                </div>
            ),
        });
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div>
                            <CardTitle>Employee Document IDs</CardTitle>
                            <CardDescription>A list of all employees with their unique database identifiers.</CardDescription>
                        </div>
                        <div className="relative w-full md:w-auto md:max-w-xs">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search by name or ID..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="border rounded-lg">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Employee Name</TableHead>
                                    <TableHead>System Employee ID</TableHead>
                                    <TableHead>Document ID</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={4} className="h-24 text-center">Loading data...</TableCell></TableRow>
                                ) : filteredEmployees.map(emp => (
                                    <TableRow key={emp.id}>
                                        <TableCell className="font-medium">{emp.name}</TableCell>
                                        <TableCell>{emp.employeeId}</TableCell>
                                        <TableCell className="font-mono text-xs">{emp.id}</TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="outline" size="sm" onClick={() => handleCopyToClipboard(emp.id)}>
                                                <Clipboard className="mr-2 h-4 w-4" />
                                                Copy ID
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
            <Toaster />
        </>
    );
}
