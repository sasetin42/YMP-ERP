export type EmailTemplateKey =
  | 'invoice'
  | 'purchase-order'
  | 'payment-receipt'
  | 'payment-reminder'
  | 'delivery-receipt'
  | 'attendance-report'
  | 'payslip'
  | 'leave-status'
  | 'low-stock'
  | 'password-reset'
  | 'welcome'
  | 'system-announcement';

export type EmailTemplateCategory = 'Sales' | 'Procurement' | 'HR & Payroll' | 'Inventory' | 'Account' | 'System';

export type EmailTemplateFont = 'arial' | 'georgia' | 'tahoma' | 'verdana' | 'trebuchet';

export interface EmailTemplateDesign {
  headerStyle: 'gradient' | 'solid';
  headerColor: string;
  headerAccentColor: string;
  buttonColor: string;
  headingColor: string;
  bodyTextColor: string;
  footerBackgroundColor: string;
  fontFamily: EmailTemplateFont;
  logoSize: number;
  headerLabel: string;
  showLogo: boolean;
  showHighlights: boolean;
  showFooter: boolean;
}

export const EMAIL_TEMPLATE_FONT_OPTIONS: ReadonlyArray<{ value: EmailTemplateFont; label: string; stack: string }> = [
  { value: 'arial', label: 'Arial / Helvetica', stack: 'Arial, Helvetica, sans-serif' },
  { value: 'georgia', label: 'Georgia / Serif', stack: "Georgia, 'Times New Roman', serif" },
  { value: 'tahoma', label: 'Tahoma / Verdana', stack: 'Tahoma, Verdana, sans-serif' },
  { value: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { value: 'trebuchet', label: 'Trebuchet MS', stack: "'Trebuchet MS', Helvetica, sans-serif" },
];

export const defaultEmailTemplateDesign: EmailTemplateDesign = {
  headerStyle: 'gradient',
  headerColor: '#0b1f47',
  headerAccentColor: '#123b82',
  buttonColor: '#2563eb',
  headingColor: '#0f172a',
  bodyTextColor: '#334155',
  footerBackgroundColor: '#f8fafc',
  fontFamily: 'arial',
  logoSize: 64,
  headerLabel: 'YAMASHITA ERP',
  showLogo: true,
  showHighlights: true,
  showFooter: true,
};

export function normalizeEmailColor(value: unknown, fallback: string): string {
  const raw = String(value || '').trim();
  const candidate = raw.startsWith('#') ? raw : `#${raw}`;
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(candidate) ? candidate.toLowerCase() : fallback;
}

export function normalizeEmailTemplateDesign(value: unknown): EmailTemplateDesign {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const fontFamily = EMAIL_TEMPLATE_FONT_OPTIONS.some((font) => font.value === source.fontFamily)
    ? source.fontFamily as EmailTemplateFont
    : defaultEmailTemplateDesign.fontFamily;
  const logoSize = Math.max(40, Math.min(96, Math.round(Number(source.logoSize) || defaultEmailTemplateDesign.logoSize)));
  const headerLabel = String(source.headerLabel === undefined ? defaultEmailTemplateDesign.headerLabel : source.headerLabel)
    .trim()
    .slice(0, 60) || defaultEmailTemplateDesign.headerLabel;

  return {
    headerStyle: source.headerStyle === 'solid' ? 'solid' : 'gradient',
    headerColor: normalizeEmailColor(source.headerColor, defaultEmailTemplateDesign.headerColor),
    headerAccentColor: normalizeEmailColor(source.headerAccentColor, defaultEmailTemplateDesign.headerAccentColor),
    buttonColor: normalizeEmailColor(source.buttonColor, defaultEmailTemplateDesign.buttonColor),
    headingColor: normalizeEmailColor(source.headingColor, defaultEmailTemplateDesign.headingColor),
    bodyTextColor: normalizeEmailColor(source.bodyTextColor, defaultEmailTemplateDesign.bodyTextColor),
    footerBackgroundColor: normalizeEmailColor(source.footerBackgroundColor, defaultEmailTemplateDesign.footerBackgroundColor),
    fontFamily,
    logoSize,
    headerLabel,
    showLogo: source.showLogo !== false,
    showHighlights: source.showHighlights !== false,
    showFooter: source.showFooter !== false,
  };
}

export interface EmailTemplate {
  subject: string;
  body: string;
  enabled: boolean;
}

export interface EmailTemplateDefinition extends EmailTemplate {
  label: string;
  description: string;
  category: EmailTemplateCategory;
  variables: string[];
}

export const EMAIL_TEMPLATE_KEYS: EmailTemplateKey[] = [
  'invoice',
  'purchase-order',
  'payment-receipt',
  'payment-reminder',
  'delivery-receipt',
  'attendance-report',
  'payslip',
  'leave-status',
  'low-stock',
  'password-reset',
  'welcome',
  'system-announcement',
];

export const EMAIL_TEMPLATE_DEFINITIONS: Record<EmailTemplateKey, EmailTemplateDefinition> = {
  invoice: {
    label: 'Invoice delivery',
    description: 'Send a polished invoice copy with amount and due-date highlights.',
    category: 'Sales',
    variables: ['customerName', 'invoiceNumber', 'amount', 'currency', 'dueDate', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Invoice {{invoiceNumber}} from {{companyName}}',
    body: `Dear {{customerName}},

Please find invoice {{invoiceNumber}} for {{currency}} {{amount}}. Payment is due on {{dueDate}}.

If you have any questions about this invoice, simply reply to this email and our accounts team will be happy to help.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'purchase-order': {
    label: 'Purchase order',
    description: 'Send a purchase order to a supplier and request delivery confirmation.',
    category: 'Procurement',
    variables: ['supplierName', 'poNumber', 'amount', 'currency', 'expectedDelivery', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Purchase Order {{poNumber}} — {{companyName}}',
    body: `Dear {{supplierName}},

Please find our purchase order {{poNumber}} for {{currency}} {{amount}}. We expect delivery on {{expectedDelivery}}.

Kindly confirm receipt of this order and your committed delivery date by replying to this email.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'payment-receipt': {
    label: 'Payment receipt',
    description: 'Confirm a customer payment with a receipt summary and remaining balance.',
    category: 'Sales',
    variables: ['customerName', 'invoiceNumber', 'receiptNumber', 'amount', 'currency', 'paymentDate', 'paymentMethod', 'balanceDue', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Payment received — {{receiptNumber}}',
    body: `Dear {{customerName}},

Thank you for your payment. We have received {{currency}} {{amount}} on {{paymentDate}} via {{paymentMethod}} for invoice {{invoiceNumber}}.

Your receipt number is {{receiptNumber}}. The remaining balance on this invoice is {{currency}} {{balanceDue}}.

Please keep this email as your official payment confirmation. If any detail does not match your records, reply to this email and we will be glad to assist.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'payment-reminder': {
    label: 'Payment reminder',
    description: 'A friendly follow-up for an invoice that is due or overdue.',
    category: 'Sales',
    variables: ['customerName', 'invoiceNumber', 'currency', 'balanceDue', 'dueDate', 'daysOverdue', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Friendly reminder: invoice {{invoiceNumber}} is due',
    body: `Dear {{customerName}},

This is a friendly reminder that invoice {{invoiceNumber}} has an outstanding balance of {{currency}} {{balanceDue}}, due on {{dueDate}}.

{{daysOverdue}} day(s) have passed since the due date. If payment has already been sent, please disregard this notice and reply with your payment reference so we can update our records.

If you need a copy of the invoice or would like to discuss payment arrangements, simply reply to this email.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'delivery-receipt': {
    label: 'Delivery receipt',
    description: 'Notify a supplier or receiving team that a delivery was received.',
    category: 'Procurement',
    variables: ['supplierName', 'drNumber', 'poNumber', 'deliveryDate', 'receivedBy', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Delivery received — {{drNumber}}',
    body: `Dear {{supplierName}},

This confirms that we received delivery {{drNumber}} for purchase order {{poNumber}} on {{deliveryDate}}.

Received by: {{receivedBy}}

Please keep this confirmation for your records. If you need a signed receiving copy, reply to this email and our procurement team will provide it.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'attendance-report': {
    label: 'Attendance report',
    description: 'Send the nightly attendance summary to managers and HR.',
    category: 'HR & Payroll',
    variables: ['date', 'present', 'totalEmployees', 'late', 'absent', 'completion', 'companyName'],
    enabled: true,
    subject: '{{companyName}} attendance report — {{date}}',
    body: `Good evening,

Attached is the attendance report for {{date}}.

Checked in: {{present}} / {{totalEmployees}} ({{completion}}%)
Late: {{late}}
Absent: {{absent}}

The full employee roster is attached as a CSV file. Please review any exceptions with the HR team.

{{companyName}}`,
  },
  payslip: {
    label: 'Payslip notification',
    description: 'Notify an employee that their payslip is ready for viewing.',
    category: 'HR & Payroll',
    variables: ['employeeName', 'payPeriod', 'payDate', 'grossPay', 'deductions', 'netPay', 'currency', 'companyName'],
    enabled: true,
    subject: 'Your {{payPeriod}} payslip is ready',
    body: `Hello {{employeeName}},

Your payslip for {{payPeriod}} is now available.

Pay date: {{payDate}}
Gross pay: {{currency}} {{grossPay}}
Deductions: {{currency}} {{deductions}}
Net pay: {{currency}} {{netPay}}

Please review your payslip in the Employee Self-Service portal. If you notice a discrepancy, contact HR or Payroll before the next payroll cutoff.

Regards,
{{companyName}}`,
  },
  'leave-status': {
    label: 'Leave request update',
    description: 'Notify an employee when a leave request is approved or rejected.',
    category: 'HR & Payroll',
    variables: ['employeeName', 'leaveType', 'startDate', 'endDate', 'status', 'approverName', 'remarks', 'companyName'],
    enabled: true,
    subject: 'Leave request {{status}} — {{employeeName}}',
    body: `Hello {{employeeName}},

Your {{leaveType}} request for {{startDate}} to {{endDate}} has been {{status}}.

Approver: {{approverName}}
Remarks: {{remarks}}

If you have questions, please contact your HR administrator.

{{companyName}}`,
  },
  'low-stock': {
    label: 'Low stock alert',
    description: 'Alert purchasing and warehouse teams when an item hits its reorder level.',
    category: 'Inventory',
    variables: ['itemName', 'sku', 'currentStock', 'reorderLevel', 'unit', 'companyName'],
    enabled: true,
    subject: 'Low stock alert — {{itemName}}',
    body: `Hello,

{{itemName}} ({{sku}}) has reached its reorder level.

On hand: {{currentStock}} {{unit}}
Reorder level: {{reorderLevel}} {{unit}}

Please review the item in Inventory and raise a purchase request if replenishment is needed.

{{companyName}}`,
  },
  'password-reset': {
    label: 'Password reset',
    description: 'Send a secure password-reset link to an ERP user.',
    category: 'Account',
    variables: ['userName', 'resetLink', 'companyName'],
    enabled: true,
    subject: 'Reset your {{companyName}} password',
    body: `Hello {{userName}},

We received a request to reset the password for your {{companyName}} account.

Use the button below to choose a new password. For your security, this link expires shortly.

If you did not request this change, you can safely ignore this email.

{{companyName}}`,
  },
  welcome: {
    label: 'Welcome / account created',
    description: 'Welcome a new employee and share their first sign-in details.',
    category: 'Account',
    variables: ['userName', 'email', 'temporaryPassword', 'loginUrl', 'companyName'],
    enabled: true,
    subject: 'Welcome to {{companyName}}',
    body: `Hello {{userName}},

Your {{companyName}} ERP account has been created.

Sign-in email: {{email}}
Temporary password: {{temporaryPassword}}

For security, you will be asked to choose a private password after your first sign-in.

Welcome aboard,
{{companyName}}`,
  },
  'system-announcement': {
    label: 'System announcement',
    description: 'Share a maintenance window, policy update, or company-wide notice.',
    category: 'System',
    variables: ['title', 'message', 'effectiveDate', 'companyName'],
    enabled: true,
    subject: '{{title}} — {{companyName}}',
    body: `Hello,

{{message}}

Effective date: {{effectiveDate}}

If you have questions, please contact your system administrator.

{{companyName}}`,
  },
};

export const emailTemplateSampleData: Record<string, string> = {
  customerName: 'Juan Dela Cruz',
  customerEmail: 'juan.delacruz@example.com',
  supplierName: 'Cavite Industrial Supply Co.',
  supplierEmail: 'orders@caviteindustrial.example',
  invoiceNumber: 'INV-2026-00184',
  poNumber: 'P.O-2026-0042',
  receiptNumber: 'OR-2026-00918',
  drNumber: 'DR-2026-00127',
  amount: '12,500.00',
  balanceDue: '5,000.00',
  currency: 'PHP',
  dueDate: 'November 30, 2026',
  expectedDelivery: 'November 20, 2026',
  date: 'November 7, 2026',
  paymentDate: 'November 7, 2026',
  paymentMethod: 'Bank transfer',
  deliveryDate: 'November 7, 2026',
  receivedBy: 'Mark Rivera',
  present: '118',
  totalEmployees: '128',
  late: '4',
  absent: '10',
  completion: '92',
  daysOverdue: '3',
  userName: 'Yaneza Marie Padua',
  employeeName: 'Yaneza Marie Padua',
  approverName: 'Maria Santos',
  email: 'yaneza.padua@example.com',
  temporaryPassword: '123456',
  loginUrl: 'https://erp.yamashitamold.ph/login',
  resetLink: 'https://erp.yamashitamold.ph/reset-password?token=example',
  leaveType: 'Vacation Leave',
  startDate: 'November 18, 2026',
  endDate: 'November 20, 2026',
  status: 'approved',
  remarks: 'Approved — enjoy your leave.',
  payPeriod: 'November 1–15, 2026',
  payDate: 'November 20, 2026',
  grossPay: '28,500.00',
  deductions: '4,320.00',
  netPay: '24,180.00',
  itemName: 'Cold Rolled Steel Sheet 1.2mm',
  sku: 'STL-CRS-12',
  currentStock: '8',
  reorderLevel: '20',
  unit: 'sheets',
  title: 'Scheduled system maintenance',
  message: 'The ERP will be unavailable on Saturday from 10:00 PM to 11:30 PM while we apply security updates.',
  effectiveDate: 'November 14, 2026',
};

export function createDefaultEmailTemplates(): Record<EmailTemplateKey, EmailTemplate> {
  return EMAIL_TEMPLATE_KEYS.reduce((templates, key) => {
    const definition = EMAIL_TEMPLATE_DEFINITIONS[key];
    templates[key] = {
      subject: definition.subject,
      body: definition.body,
      enabled: definition.enabled,
    };
    return templates;
  }, {} as Record<EmailTemplateKey, EmailTemplate>);
}

export function renderEmailTemplate(template: Pick<EmailTemplate, 'subject' | 'body'>, variables: Record<string, unknown>) {
  const replace = (value: string) =>
    String(value || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) => {
      const replacement = variables[key];
      return replacement === undefined || replacement === null ? '' : String(replacement);
    });

  return {
    subject: replace(template.subject),
    body: replace(template.body),
  };
}

export interface EmailTemplateValidation {
  missing: string[];
  unknown: string[];
  valid: boolean;
}

const AUTO_CTA_VARIABLES = new Set(['resetLink', 'loginUrl']);

export function extractEmailTemplateVariables(template: Pick<EmailTemplate, 'subject' | 'body'>): string[] {
  const tokens = `${template.subject || ''}\n${template.body || ''}`.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g);
  return Array.from(new Set(Array.from(tokens, (match) => match[1])));
}

/**
 * Checks the editable template against its declared placeholders. CTA-only
 * values such as resetLink/loginUrl are supplied by the branded email shell
 * and are therefore allowed to be absent from the plain-text body.
 */
export function validateEmailTemplate(
  template: Pick<EmailTemplate, 'subject' | 'body'>,
  definition: Pick<EmailTemplateDefinition, 'label' | 'variables'>,
): EmailTemplateValidation {
  const used = new Set(extractEmailTemplateVariables(template));
  const declared = new Set(definition.variables);
  const missing = definition.variables.filter(
    (variable) => !AUTO_CTA_VARIABLES.has(variable) && !used.has(variable),
  );
  const unknown = Array.from(used).filter((variable) => !declared.has(variable));
  return { missing, unknown, valid: missing.length === 0 && unknown.length === 0 };
}

export interface EmailTemplateSetIssue extends EmailTemplateValidation {
  key: EmailTemplateKey;
  label: string;
}

export function validateEmailTemplateSet(
  stored: Partial<Record<EmailTemplateKey, Partial<EmailTemplate>>> = {},
): EmailTemplateSetIssue[] {
  const defaults = createDefaultEmailTemplates();
  return EMAIL_TEMPLATE_KEYS.flatMap((key) => {
    const template = { ...defaults[key], ...(stored[key] || {}) };
    const result = validateEmailTemplate(template, EMAIL_TEMPLATE_DEFINITIONS[key]);
    return result.valid ? [] : [{ ...result, key, label: EMAIL_TEMPLATE_DEFINITIONS[key].label }];
  });
}
