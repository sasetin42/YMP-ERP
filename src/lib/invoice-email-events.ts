import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { Invoice, Payment } from '@/lib/data';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';
import { sendEmail, type SendEmailOutput } from '@/lib/cloudFunctions';

interface EmailCustomer {
  email?: string | null;
  contactName?: string | null;
  companyName?: string | null;
}

interface EmailSettings {
  companyName?: string | null;
  companyEmail?: string | null;
}

export interface InvoicePaymentSummary {
  totalDue: number;
  totalPaid: number;
  balanceDue: number;
  latestPayment: Payment | null;
  daysOverdue: number;
}

function money(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function getInvoicePaymentSummary(invoice: Invoice): InvoicePaymentSummary {
  const totalDue = getInvoiceGrandTotal(invoice);
  const totalPaid = (invoice.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const latestPayment = [...(invoice.payments || [])]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0] || null;
  const due = parseISO(invoice.dueDate);
  const daysOverdue = Number.isNaN(due.getTime())
    ? 0
    : Math.max(0, differenceInCalendarDays(new Date(), due));

  return {
    totalDue,
    totalPaid,
    balanceDue: Math.max(0, totalDue - totalPaid),
    latestPayment,
    daysOverdue,
  };
}

function requireCustomerEmail(customer: EmailCustomer | null | undefined): string {
  const email = String(customer?.email || '').trim();
  if (!email.includes('@')) {
    throw new Error('This customer does not have a valid email address on file.');
  }
  return email;
}

function baseTemplateData(invoice: Invoice, settings: EmailSettings) {
  return {
    customerName: invoice.customerName,
    invoiceNumber: invoice.id,
    currency: 'PHP',
    companyName: settings.companyName || '',
    companyEmail: settings.companyEmail || '',
  };
}

export async function sendInvoicePaymentReminder({
  invoice,
  customer,
  settings,
}: {
  invoice: Invoice;
  customer: EmailCustomer | null | undefined;
  settings: EmailSettings;
}): Promise<SendEmailOutput> {
  if (invoice.status === 'Draft' || invoice.status === 'Cancelled') {
    throw new Error('Only sent or unpaid invoices can receive a payment reminder.');
  }

  const summary = getInvoicePaymentSummary(invoice);
  if (summary.balanceDue <= 0) {
    throw new Error('This invoice has no outstanding balance to remind the customer about.');
  }

  const to = requireCustomerEmail(customer);
  const parsedDueDate = parseISO(invoice.dueDate);
  const dueDate = Number.isNaN(parsedDueDate.getTime()) ? invoice.dueDate : format(parsedDueDate, 'PPP');
  const result = await sendEmail({
    to,
    subject: `Payment reminder for invoice ${invoice.id}`,
    body: `Dear ${invoice.customerName},\n\nThis is a friendly reminder that invoice ${invoice.id} has an outstanding balance of PHP ${money(summary.balanceDue)}, due on ${dueDate}.\n\nIf payment has already been sent, please reply with your payment reference so we can update our records.\n\nThank you,\n${settings.companyName || ''}\n${settings.companyEmail || ''}`,
    documentId: invoice.id,
    templateKey: 'payment-reminder',
    templateData: {
      ...baseTemplateData(invoice, settings),
      dueDate,
      balanceDue: money(summary.balanceDue),
      daysOverdue: String(summary.daysOverdue),
    },
  });

  if (!result.success) throw new Error(result.message || 'The payment reminder could not be sent.');
  return result;
}

export async function sendInvoicePaymentReceipt({
  invoice,
  customer,
  settings,
}: {
  invoice: Invoice;
  customer: EmailCustomer | null | undefined;
  settings: EmailSettings;
}): Promise<SendEmailOutput> {
  const summary = getInvoicePaymentSummary(invoice);
  if (!summary.latestPayment) {
    throw new Error('Record a payment before sending a payment receipt.');
  }

  const to = requireCustomerEmail(customer);
  const payment = summary.latestPayment;
  const receiptNumber = String(payment.reference || `PAY-${invoice.id}-${payment.id}`).trim();
  const paymentDate = format(parseISO(payment.date), 'PPP');
  const result = await sendEmail({
    to,
    subject: `Payment received — ${receiptNumber}`,
    body: `Dear ${invoice.customerName},\n\nThank you for your payment of PHP ${money(Number(payment.amount) || 0)} on ${paymentDate} via ${payment.method}. Your payment reference is ${receiptNumber}.\n\nThe remaining balance on invoice ${invoice.id} is PHP ${money(summary.balanceDue)}.\n\nThank you,\n${settings.companyName || ''}\n${settings.companyEmail || ''}`,
    documentId: invoice.id,
    templateKey: 'payment-receipt',
    templateData: {
      ...baseTemplateData(invoice, settings),
      receiptNumber,
      amount: money(Number(payment.amount) || 0),
      paymentDate,
      paymentMethod: payment.method,
      balanceDue: money(summary.balanceDue),
    },
  });

  if (!result.success) throw new Error(result.message || 'The payment receipt could not be sent.');
  return result;
}