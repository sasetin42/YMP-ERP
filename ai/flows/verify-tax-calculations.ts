// src/ai/flows/verify-tax-calculations.ts
'use server';

/**
 * @fileOverview A GenAI tool to verify the accuracy of withholding tax calculations based on the latest BIR tax tables.
 *
 * - verifyTaxCalculations - A function that verifies withholding tax calculations.
 * - VerifyTaxCalculationsInput - The input type for the verifyTaxCalculations function.
 * - VerifyTaxCalculationsOutput - The return type for the verifyTaxCalculations function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const VerifyTaxCalculationsInputSchema = z.object({
  taxableIncome: z.number().describe('The taxable income of the employee.'),
  taxWithheld: z.number().describe('The amount of tax withheld from the employee.'),
  taxTable: z.string().describe('The latest BIR tax table as a string.'),
});
export type VerifyTaxCalculationsInput = z.infer<typeof VerifyTaxCalculationsInputSchema>;

const VerifyTaxCalculationsOutputSchema = z.object({
  isAccurate: z.boolean().describe('Whether the tax withheld is accurate based on the tax table.'),
  explanation: z.string().describe('The explanation of whether the tax withheld is accurate or not.'),
});
export type VerifyTaxCalculationsOutput = z.infer<typeof VerifyTaxCalculationsOutputSchema>;

export async function verifyTaxCalculations(input: VerifyTaxCalculationsInput): Promise<VerifyTaxCalculationsOutput> {
  return verifyTaxCalculationsFlow(input);
}

const verifyTaxCalculationsPrompt = ai.definePrompt({
  name: 'verifyTaxCalculationsPrompt',
  input: {schema: VerifyTaxCalculationsInputSchema},
  output: {schema: VerifyTaxCalculationsOutputSchema},
  prompt: `You are an expert tax consultant specializing in Philippine taxes.

You will receive the taxable income of an employee, the tax withheld from the employee, and the latest BIR tax table.

Your task is to determine if the tax withheld is accurate based on the tax table.

Taxable Income: {{taxableIncome}}
Tax Withheld: {{taxWithheld}}
Tax Table: {{taxTable}}

Determine if the tax withheld is accurate based on the tax table and provide an explanation.

Output in JSON format:
{
  "isAccurate": true or false,
  "explanation": "explanation of whether the tax withheld is accurate or not"
}
`,
});

const verifyTaxCalculationsFlow = ai.defineFlow(
  {
    name: 'verifyTaxCalculationsFlow',
    inputSchema: VerifyTaxCalculationsInputSchema,
    outputSchema: VerifyTaxCalculationsOutputSchema,
  },
  async input => {
    const {output} = await verifyTaxCalculationsPrompt(input);
    return output!;
  }
);
