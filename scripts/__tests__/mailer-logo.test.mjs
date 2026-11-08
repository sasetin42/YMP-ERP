import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { buildBrandedEmail, extractInlineLogo } = require('../../functions/mailer.js');
const { normalizeEmailTemplateDesign } = require('../../functions/email-design.js');

const logoData = `data:image/webp;base64,${Buffer.from('test-logo-bytes').toString('base64')}`;
const baseConfig = {
    companyName: 'Yamashita ERP',
    invoiceLogo: logoData,
    appUrl: 'https://erp.example.com',
};

const templateKeys = [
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

describe('email logo handling', () => {
    it('extracts a data URL logo as an inline CID attachment', () => {
        const logo = extractInlineLogo(baseConfig);

        expect(logo).not.toBeNull();
        expect(logo.cid).toBe('company-logo@yamashita-erp');
        expect(logo.attachment.contentType).toBe('image/webp');
        expect(logo.attachment.filename).toBe('company-logo.webp');
        expect(logo.attachment.contentDisposition).toBe('inline');
        expect(Buffer.isBuffer(logo.attachment.content)).toBe(true);
        expect(logo.attachment.content.toString()).toBe('test-logo-bytes');
    });

    it('uses the inline CID instead of a data URL when the mailer supplies one', () => {
        const html = buildBrandedEmail({
            subject: 'Test invoice',
            text: 'Test body',
            templateKey: 'invoice',
            config: baseConfig,
            inlineLogoCid: 'company-logo@yamashita-erp',
        });

        expect(html).toContain('src="cid:company-logo@yamashita-erp"');
        expect(html).not.toContain('data:image');
    });

    it('falls back to the public PNG when no inline logo is supplied', () => {
        const html = buildBrandedEmail({
            subject: 'Test invoice',
            text: 'Test body',
            templateKey: 'invoice',
            config: baseConfig,
        });

        expect(html).toContain('src="https://erp.example.com/ymplogo.png"');
        expect(html).not.toContain('data:image');
    });

    it('keeps the inline logo on every branded template', () => {
        for (const templateKey of templateKeys) {
            const html = buildBrandedEmail({
                subject: 'Test',
                text: 'Test body',
                templateKey,
                config: baseConfig,
                inlineLogoCid: 'company-logo@yamashita-erp',
            });

            expect(html, templateKey).toContain('src="cid:company-logo@yamashita-erp"');
        }
    });

    it('uses a dedicated email logo before the branding logo', () => {
        const pngLogo = `data:image/png;base64,${Buffer.from('email-logo-bytes').toString('base64')}`;
        const logo = extractInlineLogo({ emailLogo: pngLogo, invoiceLogo: logoData });

        expect(logo).not.toBeNull();
        expect(logo.attachment.contentType).toBe('image/png');
        expect(logo.attachment.filename).toBe('company-logo.png');
        expect(logo.attachment.content.toString()).toBe('email-logo-bytes');
    });

    it('applies the saved design to the shared email shell', () => {
        const html = buildBrandedEmail({
            subject: 'Test invoice',
            text: 'Test body',
            templateKey: 'invoice',
            config: {
                ...baseConfig,
                emailTemplateDesign: {
                    headerStyle: 'solid',
                    headerColor: '#112233',
                    headerAccentColor: '#445566',
                    buttonColor: '#778899',
                    headingColor: '#101010',
                    bodyTextColor: '#202020',
                    footerBackgroundColor: '#f0f0f0',
                    fontFamily: 'georgia',
                    logoSize: 80,
                    headerLabel: 'YMP MAIL',
                    showHighlights: false,
                },
            },
        });

        expect(html).toContain('background-color:#112233;background:#112233;');
        expect(html).toContain("font-family:Georgia, 'Times New Roman', serif");
        expect(html).toContain('width:80px;height:80px;');
        expect(html).toContain('YMP MAIL');
        expect(html).toContain('color:#202020;');
        expect(html).not.toContain('class="email-highlight"');
        expect(html).toContain('background:#f0f0f0');
    });

    it('can hide the logo and sanitizes invalid theme values', () => {
        const html = buildBrandedEmail({
            subject: 'Test invoice',
            text: 'Test body',
            templateKey: 'invoice',
            config: {
                ...baseConfig,
                emailTemplateDesign: {
                    headerColor: 'invalid',
                    fontFamily: 'comic-sans',
                    showLogo: false,
                },
            },
        });

        expect(html).not.toContain('<img');
        expect(html).toContain('background-color:#0b1f47');
        expect(html).toContain('font-family:Arial, Helvetica, sans-serif');
        expect(normalizeEmailTemplateDesign({ logoSize: 1 }).logoSize).toBe(40);
        expect(normalizeEmailTemplateDesign({ logoSize: 999 }).logoSize).toBe(96);
    });
});
