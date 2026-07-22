
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { z } from 'zod';
import { calculateWithholdingTax, type CalculateWithholdingTaxOutput } from '@/lib/cloudFunctions';
import { Alert, AlertTitle, AlertDescription } from './ui/alert';


const formSchema = z.object({
  taxableIncome: z.coerce.number().positive('Taxable income must be a positive number.'),
  taxTable: z.string().min(10, 'Tax table information is required and must be at least 10 characters long.'),
});

export function WithholdingTaxCalculator() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CalculateWithholdingTaxOutput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const validatedFields = formSchema.safeParse(Object.fromEntries(formData.entries()));

    if (!validatedFields.success) {
      const errors = validatedFields.error.flatten().fieldErrors;
      const errorMessages = Object.values(errors).flat().join(' ');
      setError(`Validation failed: ${errorMessages}`);
      setLoading(false);
      return;
    }

    try {
      const calculationResult = await calculateWithholdingTax(validatedFields.data);
      setResult(calculationResult);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <Card>
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <CardTitle>Withholding Tax Calculator</CardTitle>
            <CardDescription>
              Enter the employee's taxable income and the relevant tax table data. The AI will calculate the correct withholding tax.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertTitle>Error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-2">
              <Label htmlFor="taxableIncome">Taxable Income (PHP)</Label>
              <Input id="taxableIncome" name="taxableIncome" type="number" step="0.01" placeholder="e.g., 50000" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="taxTable">BIR Tax Table Data</Label>
              <Textarea
                id="taxTable"
                name="taxTable"
                placeholder="Paste the relevant portion of the BIR tax table here..."
                className="min-h-[150px]"
                required
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Calculate Tax
            </Button>
          </CardFooter>
        </form>
      </Card>

      <div className="space-y-6">
        {result ? (
          <Card className="min-h-[465px]">
            <CardHeader>
              <CardTitle>Calculation Result</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Calculated Withholding Tax</Label>
                <div className="text-3xl font-bold text-primary">
                  ₱{result.taxAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <Alert variant="default" className="bg-blue-50 border-blue-200">
                <CheckCircle2 className="h-4 w-4 text-blue-700" />
                <AlertTitle className="text-blue-800">Explanation</AlertTitle>
                <AlertDescription className="text-blue-700">
                  {result.explanation}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        ) : (
          <Card className="flex flex-col items-center justify-center p-10 text-center min-h-[465px] border-dashed">
            <ShieldCheck className="w-16 h-16 text-muted-foreground mb-4" />
            <h3 className="text-xl font-semibold">Calculated Tax</h3>
            <p className="text-muted-foreground mt-2 max-w-sm">The calculated withholding tax will appear here after you submit the form.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
