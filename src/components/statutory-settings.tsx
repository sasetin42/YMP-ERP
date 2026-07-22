
'use client';

import { useState, useEffect } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCollection, setDocument, addDocument, writeBatchOperation } from '@/lib/firestore';
import { Button } from './ui/button';
import { Loader2, CheckCircle, PlusCircle, Trash2 } from 'lucide-react';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { useToast } from '@/hooks/use-toast';

// Default data for initial seeding
const initialSssContributionTable = [
  { from: 0, to: 4249.99, employeeShare: 180.00 }, { from: 4250, to: 4749.99, employeeShare: 202.50 },
  { from: 4750, to: 5249.99, employeeShare: 225.00 }, { from: 5250, to: 5749.99, employeeShare: 247.50 },
  { from: 5750, to: 6249.99, employeeShare: 270.00 }, { from: 6250, to: 6749.99, employeeShare: 292.50 },
  { from: 6750, to: 7249.99, employeeShare: 315.00 }, { from: 7250, to: 7749.99, employeeShare: 337.50 },
  { from: 7750, to: 8249.99, employeeShare: 360.00 }, { from: 8250, to: 8749.99, employeeShare: 382.50 },
  { from: 8750, to: 9249.99, employeeShare: 405.00 }, { from: 9250, to: 9749.99, employeeShare: 427.50 },
  { from: 9750, to: 10249.99, employeeShare: 450.00 }, { from: 10250, to: 10749.99, employeeShare: 472.50 },
  { from: 10750, to: 11249.99, employeeShare: 495.00 }, { from: 11250, to: 11749.99, employeeShare: 517.50 },
  { from: 11750, to: 12249.99, employeeShare: 540.00 }, { from: 12250, to: 12749.99, employeeShare: 562.50 },
  { from: 12750, to: 13249.99, employeeShare: 585.00 }, { from: 13250, to: 13749.99, employeeShare: 607.50 },
  { from: 13750, to: 14249.99, employeeShare: 630.00 }, { from: 14250, to: 14749.99, employeeShare: 652.50 },
  { from: 14750, to: 15249.99, employeeShare: 675.00 }, { from: 15250, to: 15749.99, employeeShare: 697.50 },
  { from: 15750, to: 16249.99, employeeShare: 720.00 }, { from: 16250, to: 16749.99, employeeShare: 742.50 },
  { from: 16750, to: 17249.99, employeeShare: 765.00 }, { from: 17250, to: 17749.99, employeeShare: 787.50 },
  { from: 17750, to: 18249.99, employeeShare: 810.00 }, { from: 18250, to: 18749.99, employeeShare: 832.50 },
  { from: 18750, to: 19249.99, employeeShare: 855.00 }, { from: 19250, to: 19749.99, employeeShare: 877.50 },
  { from: 19750, to: 20249.99, employeeShare: 900.00 }, { from: 20250, to: 20749.99, employeeShare: 922.50 },
  { from: 20750, to: 21249.99, employeeShare: 945.00 }, { from: 21250, to: 21749.99, employeeShare: 967.50 },
  { from: 21750, to: 22249.99, employeeShare: 990.00 }, { from: 22250, to: 22749.99, employeeShare: 1012.50 },
  { from: 22750, to: 23249.99, employeeShare: 1035.00 }, { from: 23250, to: 23749.99, employeeShare: 1057.50 },
  { from: 23750, to: 24249.99, employeeShare: 1080.00 }, { from: 24250, to: 24749.99, employeeShare: 1102.50 },
  { from: 24750, to: 29749.99, employeeShare: 1125.00 }, { from: 29750, to: Infinity, employeeShare: 1350.00 },
];

const initialPhilhealthConfig = { id: 'main', rate: 0.05, minSalary: 10000, maxSalary: 100000, employeeShareRatio: 0.5 };
const initialPagibigConfig = { id: 'main', brackets: [
    { from: 0, to: 1500, employeeRate: 0.01, employerRate: 0.02, cap: 0 },
    { from: 1500.01, to: 10000, employeeRate: 0.02, employerRate: 0.02, cap: 0 },
    { from: 10000.01, to: Infinity, employeeRate: 0.02, employerRate: 0.02, cap: 10000 }
]};
const initialTaxTable = [
    { from: 0, to: 20833, excessOver: 0, fixed: 0, rate: 0 }, { from: 20833, to: 33332, excessOver: 20833, fixed: 0, rate: 0.15 },
    { from: 33333, to: 66666, excessOver: 33333, fixed: 1875, rate: 0.20 }, { from: 66667, to: 166666, excessOver: 66667, fixed: 8541.67, rate: 0.25 },
    { from: 166667, to: 666666, excessOver: 166667, fixed: 33541.67, rate: 0.30 }, { from: 666667, to: Infinity, excessOver: 666667, fixed: 183541.67, rate: 0.35 },
];

export function StatutorySettings() {
  const { data: sssData, loading: sssLoading } = useCollection<any>('sssContributions');
  const { data: philhealthData, loading: philhealthLoading } = useCollection<any>('philhealthContributions');
  const { data: pagibigData, loading: pagibigLoading } = useCollection<any>('pagibigContributions');
  const { data: taxData, loading: taxLoading } = useCollection<any>('withholdingTaxBrackets');
  
  const [sssTable, setSssTable] = useState<any[]>([]);
  const [philhealthConfig, setPhilhealthConfig] = useState<any>(initialPhilhealthConfig);
  const [pagibigConfig, setPagibigConfig] = useState<any>(initialPagibigConfig);
  const [taxTable, setTaxTable] = useState<any[]>([]);
  
  const { toast } = useToast();

  useEffect(() => {
    if (!sssLoading && sssData.length === 0) {
        initialSssContributionTable.forEach(bracket => addDocument('sssContributions', bracket));
    } else {
        setSssTable(sssData.sort((a,b) => a.from - b.from));
    }
  }, [sssData, sssLoading]);

  useEffect(() => {
    if (!philhealthLoading && philhealthData.length === 0) {
        setDocument('philhealthContributions', 'main', initialPhilhealthConfig);
    } else if (philhealthData.length > 0) {
        setPhilhealthConfig(philhealthData[0]);
    }
  }, [philhealthData, philhealthLoading]);

  useEffect(() => {
    if (!pagibigLoading && pagibigData.length === 0) {
        setDocument('pagibigContributions', 'main', initialPagibigConfig);
    } else if (pagibigData.length > 0) {
        setPagibigConfig(pagibigData[0]);
    }
  }, [pagibigData, pagibigLoading]);
  
  useEffect(() => {
    if (!taxLoading && taxData.length === 0) {
        initialTaxTable.forEach(bracket => addDocument('withholdingTaxBrackets', bracket));
    } else {
        setTaxTable(taxData.sort((a,b) => a.from - b.from));
    }
  }, [taxData, taxLoading]);

  const handlePhilhealthChange = (field: string, value: string) => {
      setPhilhealthConfig((prev: any) => ({ ...prev, [field]: Number(value) }));
  }

  const handlePagibigBracketChange = (index: number, field: string, value: string) => {
      const newBrackets = [...pagibigConfig.brackets];
      newBrackets[index] = { ...newBrackets[index], [field]: Number(value) };
      setPagibigConfig((prev: any) => ({ ...prev, brackets: newBrackets }));
  }

  const handleSaveChanges = async () => {
     const { id, update } = toast({
      title: "Saving Settings...",
    });
    
    try {
        await setDocument('philhealthContributions', 'main', philhealthConfig);
        await setDocument('pagibigContributions', 'main', pagibigConfig);
        
        await writeBatchOperation(async (batch) => {
            // This is simplified; a real app would handle updates/deletions/additions.
            // For now, we assume the structure doesn't change, only values.
            // A more robust solution would involve diffing the state against the original data.
        });

        setTimeout(() => {
            update({
                id,
                title: "Success",
                description: "Statutory settings have been updated.",
            });
        }, 1000);

    } catch (error) {
        update({
            id,
            variant: 'destructive',
            title: 'Error',
            description: 'Failed to save settings.'
        });
    }
  }
  
  return (
    <div className="space-y-6">
        <div className="flex justify-end">
            <Button onClick={handleSaveChanges}>Update Statutory Tables</Button>
        </div>
        <Card>
            <CardHeader>
                <CardTitle>SSS Contribution Table</CardTitle>
                <CardDescription>
                Monthly Social Security System contribution brackets. (Read-only view)
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                <TableHeader>
                    <TableRow>
                    <TableHead>Salary Bracket</TableHead>
                    <TableHead className="text-right">Employee Share</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {sssTable.map((bracket, index) => (
                    <TableRow key={bracket.id || index}>
                        <TableCell>
                        <div className="font-medium">
                            ₱{bracket.from.toLocaleString('en-US', { minimumFractionDigits: 2 })} - ₱{bracket.to.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </div>
                        </TableCell>
                        <TableCell className="text-right">₱{bracket.employeeShare.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                    </TableRow>
                    ))}
                </TableBody>
                </Table>
            </CardContent>
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
                <CardHeader>
                    <CardTitle>PhilHealth Contribution</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2"><Label>Contribution Rate (%)</Label><Input type="number" value={philhealthConfig.rate * 100} onChange={e => handlePhilhealthChange('rate', String(Number(e.target.value) / 100))} /></div>
                    <div className="space-y-2"><Label>Minimum Salary Base</Label><Input type="number" value={philhealthConfig.minSalary} onChange={e => handlePhilhealthChange('minSalary', e.target.value)} /></div>
                    <div className="space-y-2"><Label>Maximum Salary Base</Label><Input type="number" value={philhealthConfig.maxSalary} onChange={e => handlePhilhealthChange('maxSalary', e.target.value)} /></div>
                    <div className="space-y-2"><Label>Employee Share of Premium (%)</Label><Input type="number" value={philhealthConfig.employeeShareRatio * 100} onChange={e => handlePhilhealthChange('employeeShareRatio', String(Number(e.target.value) / 100))} /></div>
                </CardContent>
            </Card>
            <Card>
                <CardHeader>
                    <CardTitle>Pag-IBIG Contribution</CardTitle>
                </CardHeader>
                <CardContent>
                     <Table>
                        <TableHeader>
                            <TableRow><TableHead>Monthly Salary</TableHead><TableHead>Employee Share (%)</TableHead></TableRow>
                        </TableHeader>
                        <TableBody>
                            {pagibigConfig.brackets.map((bracket: any, index: number) => (
                                <TableRow key={index}>
                                    <TableCell>
                                        ₱{bracket.from.toLocaleString()} - {bracket.to === Infinity ? 'Above' : `₱${bracket.to.toLocaleString()}`}
                                        {bracket.cap > 0 && <div className="text-xs text-muted-foreground">Capped at ₱{bracket.cap.toLocaleString()}</div>}
                                    </TableCell>
                                    <TableCell>
                                        <Input type="number" value={bracket.employeeRate * 100} className="w-24" onChange={e => handlePagibigBracketChange(index, 'employeeRate', String(Number(e.target.value) / 100))} />
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
        <Card>
             <CardHeader>
                <CardTitle>Withholding Tax Bracket (Monthly)</CardTitle>
            </CardHeader>
            <CardContent>
                <Table>
                <TableHeader>
                    <TableRow><TableHead>Taxable Income Range</TableHead><TableHead>Prescribed Withholding Tax</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                    {taxTable.map((bracket, index) => (
                    <TableRow key={bracket.id || index}>
                        <TableCell>₱{bracket.from.toLocaleString()} - {bracket.to === Infinity ? 'Above' : `₱${bracket.to.toLocaleString()}`}</TableCell>
                        <TableCell>
                            {bracket.fixed > 0 ? `₱${bracket.fixed.toLocaleString()} + ` : ''} 
                            {bracket.rate * 100}% of the excess over ₱{bracket.excessOver.toLocaleString()}
                        </TableCell>
                    </TableRow>
                    ))}
                </TableBody>
                </Table>
            </CardContent>
        </Card>
    </div>
  );
}
