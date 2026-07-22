
'use client';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { withholdingTaxTable } from "@/lib/data";

export function TaxBracketTable() {

  const formatIncome = (value: number) => {
    if (value === Infinity) return 'and above';
    return `₱${value.toLocaleString('en-US', { minimumFractionDigits: 0 })}`;
  }
  
  return (
    <Card>
      <CardHeader>
        <CardTitle>Withholding Tax Bracket (Monthly)</CardTitle>
        <CardDescription>
          Based on the Bureau of Internal Revenue (BIR) TRAIN Law for monthly taxable income.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Taxable Income Range</TableHead>
              <TableHead>Prescribed Withholding Tax</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {withholdingTaxTable.map((bracket, index) => (
              <TableRow key={index}>
                <TableCell>
                  <div className="font-medium">{formatIncome(bracket.from)} - {formatIncome(bracket.to)}</div>
                </TableCell>
                <TableCell>
                  {bracket.fixed > 0 ? `${formatIncome(bracket.fixed)} + ` : ''} 
                  {bracket.rate * 100}% of the excess over {formatIncome(bracket.excessOver)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
