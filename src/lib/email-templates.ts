export type EmailTemplateKey =
  | 'invoice'
  | 'purchase-order'
  | 'attendance-report'
  | 'password-reset'
  | 'welcome'
  | 'leave-status';

export interface EmailTemplate {
  subject: string;
  body: string;
  enabled: boolean;
}

export interface EmailTemplateDefinition extends EmailTemplate {
  label: string;
  description: string;
  variables: string[];
}

export const EMAIL_TEMPLATE_KEYS: EmailTemplateKey[] = [
  'invoice',
  'purchase-order',
  'attendance-report',
  'password-reset',
  'welcome',
  'leave-status',
];

export const EMAIL_TEMPLATE_DEFINITIONS: Record<EmailTemplateKey, EmailTemplateDefinition> = {
  invoice: {
    label: 'Invoice delivery',
    description: 'Sent when an invoice is emailed to a customer.',
    variables: ['customerName', 'invoiceNumber', 'amount', 'currency', 'dueDate', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Invoice {{invoiceNumber}} from {{companyName}}',
    body: `Dear {{customerName}},

Please find invoice {{invoiceNumber}} for {{currency}} {{amount}}. Payment is due on {{dueDate}}.

If you have any questions about this invoice, simply reply to this email.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'purchase-order': {
    label: 'Purchase order',
    description: 'Sent when a purchase order is emailed to a supplier.',
    variables: ['supplierName', 'poNumber', 'amount', 'currency', 'expectedDelivery', 'companyName', 'companyEmail'],
    enabled: true,
    subject: 'Purchase Order {{poNumber}} — {{companyName}}',
    body: `Dear {{supplierName}},

Please find our purchase order {{poNumber}} for {{currency}} {{amount}}. We expect delivery on {{expectedDelivery}}.

Please confirm receipt and your committed delivery date by replying to this email.

Thank you,
{{companyName}}
{{companyEmail}}`,
  },
  'attendance-report': {
    label: 'Attendance report',
    description: 'Sent to managers with the nightly attendance summary.',
    variables: ['date', 'present', 'totalEmployees', 'late', 'absent', 'completion', 'companyName'],
    enabled: true,
    subject: '{{companyName}} attendance report — {{date}}',
    body: `Good evening,

Attached is the attendance report for {{date}}.

Checked in: {{present}} / {{totalEmployees}} ({{completion}}%)
Late: {{late}}
Absent: {{absent}}

The full employee roster is attached as a CSV file.

{{companyName}}`,
  },
  'password-reset': {
    label: 'Password reset',
    description: 'Sent when a user requests a password reset.',
    variables: ['userName', 'resetLink', 'companyName'],
    enabled: true,
    subject: 'Reset your {{companyName}} password',
    body: `Hello {{userName}},

We received a request to reset the password for your {{companyName}} account.

Use this link to choose a new password:
{{resetLink}}

If you did not request this change, you can safely ignore this email.

{{companyName}}`,
  },
  welcome: {
    label: 'Welcome / account created',
    description: 'Sent when a new employee account is provisioned.',
    variables: ['userName', 'email', 'temporaryPassword', 'loginUrl', 'companyName'],
    enabled: true,
    subject: 'Welcome to {{companyName}}',
    body: `Hello {{userName}},

Your {{companyName}} ERP account has been created.

Sign-in email: {{email}}
Temporary password: {{temporaryPassword}}
Sign in here: {{loginUrl}}

For security, you will be asked to choose a private password after your first sign-in.

Welcome aboard,
{{companyName}}`,
  },
  'leave-status': {
    label: 'Leave request update',
    description: 'Sent when a leave request is approved or rejected.',
    variables: ['employeeName', 'leaveType', 'startDate', 'endDate', 'status', 'companyName'],
    enabled: true,
    subject: 'Leave request {{status}} — {{employeeName}}',
    body: `Hello {{employeeName}},

Your {{leaveType}} request for {{startDate}} to {{endDate}} has been {{status}}.

If you have questions, please contact your HR administrator.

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
  amount: '12,500.00',
  currency: 'PHP',
  dueDate: 'November 30, 2026',
  expectedDelivery: 'November 20, 2026',
  date: 'November 7, 2026',
  present: '118',
  totalEmployees: '128',
  late: '4',
  absent: '10',
  completion: '92',
  userName: 'Yaneza Marie Padua',
  employeeName: 'Yaneza Marie Padua',
  email: 'yaneza.padua@example.com',
  temporaryPassword: '123456',
  loginUrl: 'https://erp.yamashitamold.ph/login',
  resetLink: 'https://erp.yamashitamold.ph/reset-password?token=example',
  leaveType: 'Vacation Leave',
  startDate: 'November 18, 2026',
  endDate: 'November 20, 2026',
  status: 'approved',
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
