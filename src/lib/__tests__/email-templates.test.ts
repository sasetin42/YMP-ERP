import { describe, expect, it } from 'vitest';
import {
  createDefaultEmailTemplates,
  defaultEmailTemplateDesign,
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_KEYS,
  emailTemplateSampleData,
  normalizeEmailTemplateDesign,
  renderEmailTemplate,
  validateEmailTemplate,
  validateEmailTemplateSet,
} from '../email-templates';

describe('email templates', () => {
  it('provides a default template for every transactional email', () => {
    const templates = createDefaultEmailTemplates();
    expect(Object.keys(templates)).toHaveLength(EMAIL_TEMPLATE_KEYS.length);
    expect(templates.invoice.subject).toContain('{{invoiceNumber}}');
    expect(templates['attendance-report'].body).toContain('{{present}}');
    expect(templates['payment-receipt'].body).toContain('{{receiptNumber}}');
    expect(templates.payslip.body).toContain('{{netPay}}');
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

  it('flags missing and unknown placeholders before saving or sending', () => {
    const templates = createDefaultEmailTemplates();
    const definition = EMAIL_TEMPLATE_DEFINITIONS.invoice;
    const incomplete = validateEmailTemplate(
      { subject: 'Invoice {{invoiceNumber}}', body: 'Hello {{customerNmae}}' },
      definition,
    );

    expect(incomplete.valid).toBe(false);
    expect(incomplete.missing).toContain('amount');
    expect(incomplete.unknown).toContain('customerNmae');

    const complete = validateEmailTemplate(templates.invoice, definition);
    expect(complete.valid).toBe(true);

    // The reset link is delivered through the CTA, not the plain-text body.
    expect(validateEmailTemplate(templates['password-reset'], EMAIL_TEMPLATE_DEFINITIONS['password-reset']).valid).toBe(true);
    expect(validateEmailTemplateSet({})).toHaveLength(0);
    expect(validateEmailTemplateSet({
      invoice: { subject: 'Invoice', body: 'Hello' },
    })).toEqual([expect.objectContaining({ key: 'invoice', label: 'Invoice delivery' })]);
  });

  it('normalizes email theme values and keeps safe defaults', () => {
    const design = normalizeEmailTemplateDesign({
      headerStyle: 'solid',
      headerColor: '#123',
      headerAccentColor: 'not-a-color',
      buttonColor: '#778899',
      headingColor: '#101010',
      bodyTextColor: '#202020',
      footerBackgroundColor: '#f0f0f0',
      fontFamily: 'georgia',
      logoSize: 999,
      headerLabel: '  YMP MAIL  ',
      showLogo: false,
      showHighlights: false,
      showFooter: false,
    });

    expect(design.headerStyle).toBe('solid');
    expect(design.headerColor).toBe('#123');
    expect(design.headerAccentColor).toBe(defaultEmailTemplateDesign.headerAccentColor);
    expect(design.buttonColor).toBe('#778899');
    expect(design.fontFamily).toBe('georgia');
    expect(design.logoSize).toBe(96);
    expect(design.headerLabel).toBe('YMP MAIL');
    expect(design.showLogo).toBe(false);
    expect(design.showHighlights).toBe(false);
    expect(design.showFooter).toBe(false);
  });
});
