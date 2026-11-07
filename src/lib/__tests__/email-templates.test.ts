import { describe, expect, it } from 'vitest';
import {
  createDefaultEmailTemplates,
  emailTemplateSampleData,
  renderEmailTemplate,
} from '../email-templates';

describe('email templates', () => {
  it('provides a default template for every transactional email', () => {
    const templates = createDefaultEmailTemplates();
    expect(Object.keys(templates)).toHaveLength(6);
    expect(templates.invoice.subject).toContain('{{invoiceNumber}}');
    expect(templates['attendance-report'].body).toContain('{{present}}');
  });

  it('replaces placeholders and leaves unknown variables blank', () => {
    const rendered = renderEmailTemplate(
      {
        subject: 'Invoice {{invoiceNumber}} for {{customerName}}',
        body: 'Hello {{customerName}} — {{missingVariable}}',
      },
      { invoiceNumber: 'INV-001', customerName: 'Juan Dela Cruz' },
    );

    expect(rendered.subject).toBe('Invoice INV-001 for Juan Dela Cruz');
    expect(rendered.body).toBe('Hello Juan Dela Cruz — ');
  });

  it('renders the sample data without leaving template tokens behind', () => {
    const templates = createDefaultEmailTemplates();
    Object.values(templates).forEach((template) => {
      const rendered = renderEmailTemplate(template, emailTemplateSampleData);
      expect(rendered.subject).not.toMatch(/\{\{/);
      expect(rendered.body).not.toMatch(/\{\{/);
    });
  });
});
