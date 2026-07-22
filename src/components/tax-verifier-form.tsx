
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { CheckCircle2, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { z } from 'zod';
import { verifyTaxCalculations, type VerifyTaxCalculationsOutput } from '@/lib/cloudFunctions';

const formSchema = z.object({
  taxableIncome: z.coerce.number().positive('Taxable income must be a positive number.'),
  taxWithheld: z.coerce.number().positive('Tax withheld must be a positive number.'),
  taxTable: z.string().min(10, 'Tax table information is required and must be at least 10 characters long.'),
});

export function TaxVerifierForm() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyTaxCalculationsOutput | null>(null);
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
      const verificationResult = await verifyTaxCalculations(validatedFields.data);
      setResult(verificationResult);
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
            <CardTitle>Tax Verification Tool</CardTitle>
            <CardDescription>
              Enter details to verify withholding tax calculations using the latest BIR tax table. The AI will cross-reference the data provided.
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
              <Label htmlFor="taxWithheld">Tax Withheld (PHP)</Label>
              <Input id="taxWithheld" name="taxWithheld" type="number" step="0.01" placeholder="e.g., 4583.33" required />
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
              Verify Accuracy
            </Button>
          </CardFooter>
        </form>
      </Card>

      <div className="space-y-6">
        {result ? (
          <Alert variant={result.isAccurate ? 'default' : 'destructive'} className={result.isAccurate ? 'border-green-300 bg-green-50' : ''}>
            {result.isAccurate ? <CheckCircle2 className="h-4 w-4 text-green-700" /> : <XCircle className="h-4 w-4" />}
            <AlertTitle className={result.isAccurate ? 'text-green-800' : ''}>{result.isAccurate ? 'Calculation is Accurate' : 'Calculation is Inaccurate'}</AlertTitle>
            <AlertDescription className={result.isAccurate ? 'text-green-700' : ''}>
              {result.explanation}
            </AlertDescription>
          </Alert>
        ) : (
          <Card className="flex flex-col items-center justify-center p-10 text-center min-h-[465px] border-dashed">
            <ShieldCheck className="w-16 h-16 text-muted-foreground mb-4" />
            <h3 className="text-xl font-semibold">Verification Result</h3>
            <p className="text-muted-foreground mt-2 max-w-sm">The result from the AI-powered tax verification will appear here once you submit the form.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
