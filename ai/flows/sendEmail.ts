
'use server';

/**
 * @fileOverview A Genkit flow to handle sending emails.
 * In a real application, this would integrate with an email service like SendGrid or Resend.
 * For this prototype, it simulates the email sending process and logs the action.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { addDocument } from '@/lib/firestore-server';
import { serverTimestamp } from 'firebase/firestore';

const SendEmailInputSchema = z.object({
  to: z.string().email().describe('The recipient\'s email address.'),
  subject: z.string().describe('The subject line of the email.'),
  body: z.string().describe('The plain text body of the email.'),
  documentId: z.string().describe('The ID of the document being sent, for logging purposes.'),
});
export type SendEmailInput = z.infer<typeof SendEmailInputSchema>;

const SendEmailOutputSchema = z.object({
  success: z.boolean().describe('Whether the email was sent successfully.'),
  message: z.string().describe('A message indicating the result of the operation.'),
});
export type SendEmailOutput = z.infer<typeof SendEmailOutputSchema>;

export async function sendEmail(input: SendEmailInput): Promise<SendEmailOutput> {
  return sendEmailFlow(input);
}

const sendEmailFlow = ai.defineFlow(
  {
    name: 'sendEmailFlow',
    inputSchema: SendEmailInputSchema,
    outputSchema: SendEmailOutputSchema,
  },
  async (input) => {
    // This is a simulation. In a real application, you would integrate with an email service here.
    
    // Simulate a network delay
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Log the action to Firestore for auditing purposes
    try {
        await addDocument('securityLogs', {
            timestamp: serverTimestamp(),
            event: "Email Sent",
            user: "System",
            ip: "N/A",
            status: "Success",
            details: `Email sent to ${input.to} for document ${input.documentId}`
        });
    } catch (error) {
        // Log failure but still return a success message to the client as this is a background task
        console.error("Failed to log email send event:", error);
    }

    return {
      success: true,
      message: `Email successfully sent to ${input.to}.`,
    };
  }
);
