
'use server';

/**
 * @fileOverview A GenAI tool to calculate withholding tax based on income and a tax table.
 *
 * - calculateWithholdingTax - A function that calculates withholding tax.
 * - CalculateWithholdingTaxInput - The input type for the function.
 * - CalculateWithholdingTaxOutput - The return type for the function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const CalculateWithholdingTaxInputSchema = z.object({
  taxableIncome: z.number().describe('The taxable income of the employee.'),
  taxTable: z.string().describe('The latest BIR tax table as a string, including brackets, fixed amounts, and rates.'),
});
export type CalculateWithholdingTaxInput = z.infer<typeof CalculateWithholdingTaxInputSchema>;

const CalculateWithholdingTaxOutputSchema = z.object({
  taxAmount: z.number().describe('The calculated withholding tax amount.'),
  explanation: z.string().describe('A step-by-step explanation of how the tax was calculated based on the provided table.'),
});
export type CalculateWithholdingTaxOutput = z.infer<typeof CalculateWithholdingTaxOutputSchema>;

export async function calculateWithholdingTax(input: CalculateWithholdingTaxInput): Promise<CalculateWithholdingTaxOutput> {
  return calculateWithholdingTaxFlow(input);
}

const calculateTaxPrompt = ai.definePrompt({
  name: 'calculateWithholdingTaxPrompt',
  input: {schema: CalculateWithholdingTaxInputSchema},
  output: {schema: CalculateWithholdingTaxOutputSchema},
  prompt: `You are an expert tax consultant specializing in Philippine taxes.

You will receive the taxable income of an employee and the latest BIR tax table.

Your task is to calculate the correct withholding tax based on the provided table. Show the step-by-step calculation in the explanation.

Taxable Income: {{taxableIncome}}
Tax Table: {{taxTable}}

Calculate the withholding tax and provide a detailed explanation of the calculation process.

Output in JSON format.
`,
});

const calculateWithholdingTaxFlow = ai.defineFlow(
  {
    name: 'calculateWithholdingTaxFlow',
    inputSchema: CalculateWithholdingTaxInputSchema,
    outputSchema: CalculateWithholdingTaxOutputSchema,
  },
  async input => {
    const {output} = await calculateTaxPrompt(input);
    return output!;
  }
);
