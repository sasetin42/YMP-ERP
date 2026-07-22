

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
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Award, Calculator } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { useCollection } from '@/lib/firestore';

interface Employee {
  id: string;
  name: string;
  salary: number;
  salaryType: 'Monthly' | 'Semi-Monthly' | 'Weekly' | 'Daily';
  dateOfJoining: string;
  status: 'Active' | 'Inactive' | 'On Leave';
  thirteenthMonthPay?: number;
}

interface ThirteenthMonthResult {
  employeeId: string;
  employeeName: string;
  totalBasicSalary: number;
  monthsOfService: number;
  proRatedPay: number;
}

export default function ThirteenthMonthPage() {
  const { data: employees, loading } = useCollection<Employee>('employees');
  const [calculationResult, setCalculationResult] = useState<ThirteenthMonthResult[]>([]);
  const [targetYear, setTargetYear] = useState<string>(new Date().getFullYear().toString());
  const { toast } = useToast();

  const handleCalculate = () => {
    if (!employees) return;
    const year = parseInt(targetYear, 10);
    const activeEmployees = employees.filter(e => e.status === 'Active');

    const results: ThirteenthMonthResult[] = activeEmployees.map(employee => {
      const joiningDate = new Date(employee.dateOfJoining);
      const joiningYear = joiningDate.getFullYear();
      let monthsOfService = 0;

      if (joiningYear < year) {
        monthsOfService = 12;
      } else if (joiningYear === year) {
        // Calculate months from joining date to end of year
        monthsOfService = 12 - joiningDate.getMonth();
      }
      
      const monthlySalary = employee.salaryType === 'Monthly' ? employee.salary : 
                            employee.salaryType === 'Semi-Monthly' ? employee.salary * 2 :
                            employee.salary; // Assuming daily/weekly are not standard for this calc.

      // Total basic salary earned during the year
      const totalBasicSalary = monthlySalary * monthsOfService;

      // Pro-rated 13th month pay formula
      const proRatedPay = totalBasicSalary / 12;

      return {
        employeeId: employee.id,
        employeeName: employee.name,
        totalBasicSalary: totalBasicSalary,
        monthsOfService,
        proRatedPay
      };
    });

    setCalculationResult(results);
    toast({
      title: "Calculation Complete",
      description: `13th month pay for ${year} has been calculated for ${results.length} active employees.`,
    });
  };
  
  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let i = currentYear; i >= currentYear - 5; i--) {
        years.push(i.toString());
    }
    return years;
  }, []);

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <Award className="h-8 w-8 text-primary" />
            <div>
              <CardTitle>13th Month Pay Computation</CardTitle>
              <CardDescription>
                Calculate the pro-rated 13th month pay for all active employees for a selected year.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 mb-6 border rounded-lg bg-muted/20">
            <div className='flex-1'>
                <h3 className='font-semibold'>Select Calculation Year</h3>
                <p className='text-sm text-muted-foreground'>Choose the year for which you want to compute the 13th month pay.</p>
            </div>
            <Select value={targetYear} onValueChange={setTargetYear}>
                <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Select Year" />
                </SelectTrigger>
                <SelectContent>
                    {availableYears.map(year => (
                        <SelectItem key={year} value={year}>{year}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Button onClick={handleCalculate}>
              <Calculator className="mr-2 h-4 w-4" />
              Calculate Pay
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee Name</TableHead>
                <TableHead>Total Basic Salary ({targetYear})</TableHead>
                <TableHead>Months of Service</TableHead>
                <TableHead className="text-right">Calculated 13th Month Pay</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {calculationResult.length > 0 ? (
                calculationResult.map((result) => (
                  <TableRow key={result.employeeId}>
                    <TableCell className="font-medium">{result.employeeName}</TableCell>
                    <TableCell>₱{result.totalBasicSalary.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                    <TableCell>{result.monthsOfService}</TableCell>
                    <TableCell className="text-right font-semibold">₱{result.proRatedPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center">
                    No calculation has been run yet. Click "Calculate Pay" to begin.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter>
            <p className='text-xs text-muted-foreground'>
                Calculation is based on the formula: (Total Basic Salary Earned in the Year) / 12. This does not include other earnings like allowances or overtime.
            </p>
        </CardFooter>
      </Card>
      <Toaster />
    </>
  );
}
