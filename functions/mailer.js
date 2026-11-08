/**
 * Transactional email delivery for YAMASHITA ERP.
 *
 * SMTP is configured from System Settings → Email & SMTP. The SMTP password
 * lives in the server-only `systemSecrets/smtp` document and is never returned
 * to the browser. Resend remains available as a fallback when its environment
 * variables are present.
 */
const nodemailer = require('nodemailer');
const admin = require('firebase-admin');
const { EMAIL_TEMPLATE_FONTS, normalizeEmailTemplateDesign, darkenHex } = require('./email-design');

function normalizeRecipients(to) {
    return (Array.isArray(to) ? to : [to])
        .flatMap((value) => String(value || '').split(/[,;\s]+/))
        .map((value) => value.trim())
        .filter((value) => value.includes('@'));
}

function normalizeAttachments(attachments) {
    if (!Array.isArray(attachments)) return undefined;
    return attachments.map((attachment) => ({
        ...attachment,
        ...(attachment && typeof attachment.content === 'string' && !attachment.encoding ? { encoding: 'base64' } : {}),
    }));
}

function renderTemplate(value, data = {}) {
    return String(value || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key) => {
        const replacement = data[key];
        return replacement === undefined || replacement === null ? '' : String(replacement);
    });
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function bodyToHtml(value, color = '#334155') {
    return String(value || '')
        .split(/\n{2,}/)
        .map((paragraph) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.75;color:${color};">${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
        .join('');
}

const TEMPLATE_META = {
    invoice: { eyebrow: 'ACCOUNTS RECEIVABLE', cta: 'View invoice', path: '/dashboard/sales/invoicing' },
    'purchase-order': { eyebrow: 'PROCUREMENT', cta: 'View purchase order', path: '/dashboard/purchases/orders' },
    'payment-receipt': { eyebrow: 'PAYMENT CONFIRMATION', cta: 'View collections', path: '/dashboard/sales/collections' },
    'payment-reminder': { eyebrow: 'PAYMENT REMINDER', cta: 'View invoice', path: '/dashboard/sales/invoicing' },
    'delivery-receipt': { eyebrow: 'RECEIVING CONFIRMATION', cta: 'Open procurement', path: '/dashboard/purchases/orders' },
    'attendance-report': { eyebrow: 'ATTENDANCE SUMMARY', cta: 'Open attendance', path: '/dashboard/attendance' },
    payslip: { eyebrow: 'PAYROLL NOTICE', cta: 'Open my payslip', path: '/dashboard/employee-page' },
    'leave-status': { eyebrow: 'LEAVE REQUEST', cta: 'View leave request', path: '/dashboard/leave-request' },
    'low-stock': { eyebrow: 'INVENTORY ALERT', cta: 'Review inventory', path: '/dashboard/inventory/product-stock' },
    'password-reset': { eyebrow: 'ACCOUNT SECURITY', cta: 'Reset password', path: '/login' },
    welcome: { eyebrow: 'WELCOME TO THE TEAM', cta: 'Sign in to the ERP', path: '/login' },
    'system-announcement': { eyebrow: 'SYSTEM ANNOUNCEMENT', cta: 'Open the ERP', path: '/dashboard' },
};

function absoluteUrl(value, baseUrl) {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^(https?:|data:)/i.test(url)) return url;
    const base = String(baseUrl || 'https://ymp-erp.web.app').replace(/\/+$/, '');
    return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

function emailLogoUrl(value, baseUrl, inlineLogoCid) {
    const cid = String(inlineLogoCid || '').trim();
    if (cid) return `cid:${cid}`;

    const url = String(value || '').trim();
    // Email clients such as Gmail block data: image URLs. Use the public PNG
    // when a caller did not provide an inline attachment for a data URL.
    if (!url || /^(data|blob):/i.test(url)) {
        return absoluteUrl('/ymplogo.png', baseUrl);
    }
    return absoluteUrl(url, baseUrl);
}

const INLINE_LOGO_CID = 'company-logo@yamashita-erp';

function extractInlineLogo(config) {
    const raw = String(config.emailLogo || config.invoiceLogo || config.companyLogo || '').trim();
    const match = raw.match(/^data:(image\/(?:png|jpe?g|gif|webp));base64,([a-z0-9+/=\s]+)$/i);
    if (!match) return null;

    const contentType = match[1].toLowerCase();
    const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
    const content = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (!content.length) return null;

    return {
        cid: INLINE_LOGO_CID,
        attachment: {
            filename: `company-logo.${extension}`,
            content,
            contentType,
            cid: INLINE_LOGO_CID,
            contentDisposition: 'inline',
        },
    };
}

function highlightRows(templateKey, data) {
    const amount = (value) => value === undefined || value === null || value === '' ? '' : String(value);
    const rows = {
        invoice: [['Invoice number', amount(data.invoiceNumber)], ['Amount due', `${amount(data.currency)} ${amount(data.amount)}`.trim()], ['Due date', amount(data.dueDate)]],
        'purchase-order': [['Purchase order', amount(data.poNumber)], ['Order value', `${amount(data.currency)} ${amount(data.amount)}`.trim()], ['Expected delivery', amount(data.expectedDelivery)]],
        'payment-receipt': [['Receipt number', amount(data.receiptNumber)], ['Amount received', `${amount(data.currency)} ${amount(data.amount)}`.trim()], ['Balance due', `${amount(data.currency)} ${amount(data.balanceDue)}`.trim()], ['Payment date', amount(data.paymentDate)]],
        'payment-reminder': [['Invoice', amount(data.invoiceNumber)], ['Outstanding balance', `${amount(data.currency)} ${amount(data.balanceDue)}`.trim()], ['Due date', amount(data.dueDate)], ['Days overdue', amount(data.daysOverdue)]],
        'delivery-receipt': [['Delivery receipt', amount(data.drNumber)], ['Purchase order', amount(data.poNumber)], ['Delivered', amount(data.deliveryDate)], ['Received by', amount(data.receivedBy)]],
        'attendance-report': [['Report date', amount(data.date)], ['Present', `${amount(data.present)} / ${amount(data.totalEmployees)}`], ['Late', amount(data.late)], ['Absent', amount(data.absent)]],
        payslip: [['Pay period', amount(data.payPeriod)], ['Pay date', amount(data.payDate)], ['Net pay', `${amount(data.currency)} ${amount(data.netPay)}`.trim()], ['Deductions', `${amount(data.currency)} ${amount(data.deductions)}`.trim()]],
        'leave-status': [['Leave type', amount(data.leaveType)], ['Dates', `${amount(data.startDate)} – ${amount(data.endDate)}`], ['Status', amount(data.status)], ['Approver', amount(data.approverName)]],
        'low-stock': [['Item', amount(data.itemName)], ['SKU', amount(data.sku)], ['On hand', `${amount(data.currentStock)} ${amount(data.unit)}`.trim()], ['Reorder level', `${amount(data.reorderLevel)} ${amount(data.unit)}`.trim()]],
        'system-announcement': [['Effective date', amount(data.effectiveDate)]],
    };
    return (rows[templateKey] || []).filter(([, value]) => value);
}

function buildBrandedEmail({ subject, text, config = {}, templateKey = '', templateData = {}, inlineLogoCid = '' }) {
    const companyName = config.companyName || config.fromName || 'Yamashita Mold Philippines Corporation';
    const design = normalizeEmailTemplateDesign(config.emailTemplateDesign);
    const fontStack = EMAIL_TEMPLATE_FONTS[design.fontFamily] || EMAIL_TEMPLATE_FONTS.arial;
    const buttonHover = darkenHex(design.buttonColor);
    const headerBackground = design.headerStyle === 'solid'
        ? design.headerColor
        : `linear-gradient(135deg,${design.headerColor} 0%,${design.headerAccentColor} 55%,${design.buttonColor} 100%)`;
    const logoBoxSize = design.logoSize + 16;
    const logoCellWidth = logoBoxSize + 14;
    const logoUrl = emailLogoUrl(
        config.emailLogo || config.invoiceLogo || config.companyLogo || '/ymplogo.png',
        config.appUrl || 'https://ymp-erp.web.app',
        inlineLogoCid,
    );
    const meta = TEMPLATE_META[templateKey] || { eyebrow: 'MESSAGE FROM ' + companyName.toUpperCase(), cta: 'Open the ERP', path: '/dashboard' };
    const directLink = templateKey === 'password-reset'
        ? templateData.resetLink
        : templateKey === 'welcome'
            ? (templateData.loginUrl || '/login')
            : meta.path;
    const ctaUrl = absoluteUrl(directLink, config.appUrl || 'https://ymp-erp.web.app');
    const rows = highlightRows(templateKey, templateData || {});
    const rowPairs = [];
    for (let index = 0; index < rows.length; index += 2) {
        rowPairs.push(rows.slice(index, index + 2));
    }
    const highlights = rowPairs.length
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 8px;border-collapse:separate;border-spacing:8px;">${rowPairs.map((pair) => `<tr>${pair.map(([label, value]) => `<td class="email-highlight" style="width:50%;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;vertical-align:top;"><div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;font-weight:700;margin-bottom:4px;">${escapeHtml(label)}</div><div style="font-size:14px;line-height:1.45;color:${design.headingColor};font-weight:700;">${escapeHtml(value)}</div></td>`).join('')}</tr>`).join('')}</table>`
        : '';
    const safeSubject = escapeHtml(subject);
    const safeCompany = escapeHtml(companyName);
    const logoCell = design.showLogo
        ? `<td width="${logoCellWidth}" valign="middle"><div style="width:${logoBoxSize}px;height:${logoBoxSize}px;background:#ffffff;border-radius:14px;padding:8px;text-align:center;box-sizing:border-box;"><img src="${escapeHtml(logoUrl)}" width="${design.logoSize}" height="${design.logoSize}" alt="${safeCompany}" style="display:block;width:${design.logoSize}px;height:${design.logoSize}px;object-fit:contain;margin:auto;border:0;image-rendering:auto;" /></div></td>`
        : '';
    const contactBits = [
        config.companyAddress,
        config.companyPhone,
        config.companyEmail,
        config.companyWebsite,
    ].filter(Boolean).map((value) => escapeHtml(value)).join(' &nbsp;·&nbsp; ');

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${safeSubject}</title>
  <style>
    body{margin:0;padding:0;background:#eef3f9;}
    table{border-collapse:collapse;}
    .email-button:hover{background:${buttonHover} !important;}
    @media only screen and (max-width:620px){
      .email-shell{width:100% !important;}
      .email-pad{padding:24px 20px !important;}
      .email-highlight{display:block !important;width:100% !important;box-sizing:border-box;margin:0 0 8px !important;}
      .email-header{padding:26px 20px !important;}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#eef3f9;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(String(text || '').slice(0, 140))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3f9;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" class="email-shell" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:640px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 18px 50px rgba(15,23,42,.12);">
        <tr><td class="email-header" style="padding:30px 34px;background-color:${design.headerColor};background:${headerBackground};font-family:${fontStack};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            ${logoCell}
            <td valign="middle"${design.showLogo ? ' style="padding-left:16px;"' : ''}><div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#bfdbfe;font-weight:700;">${escapeHtml(design.headerLabel)}</div><div style="font-size:18px;line-height:1.3;color:#ffffff;font-weight:800;margin-top:2px;">${safeCompany}</div></td>
          </tr></table>
          <div style="display:inline-block;margin-top:20px;padding:6px 10px;border:1px solid rgba(191,219,254,.35);border-radius:999px;color:#dbeafe;font-size:10px;font-weight:700;letter-spacing:.12em;">${escapeHtml(meta.eyebrow)}</div>
        </td></tr>
        <tr><td class="email-pad" style="padding:34px 34px 26px;font-family:${fontStack};color:${design.bodyTextColor};">
          <h1 style="margin:0 0 18px;font-size:24px;line-height:1.35;color:${design.headingColor};font-weight:800;letter-spacing:-.02em;">${safeSubject}</h1>
          ${bodyToHtml(text, design.bodyTextColor)}
          ${design.showHighlights ? highlights : ''}
          ${ctaUrl ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 4px;"><tr><td style="border-radius:10px;background:${design.buttonColor};"><a class="email-button" href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:13px 22px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;border-radius:10px;transition:background .2s;">${escapeHtml(meta.cta)} &rarr;</a></td></tr></table>` : ''}
          <div style="margin-top:26px;padding-top:18px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.7;color:#64748b;">This is an automated message from the ${safeCompany} ERP. Please do not reply to an unattended mailbox.</div>
        </td></tr>
        ${design.showFooter ? `<tr><td style="padding:20px 34px 26px;background:${design.footerBackgroundColor};border-top:1px solid #e2e8f0;font-family:${fontStack};"><div style="font-size:13px;font-weight:700;color:${design.headingColor};margin-bottom:4px;">${safeCompany}</div><div style="font-size:11px;line-height:1.7;color:#64748b;">${contactBits || 'Yamashita Mold Philippines Corporation'}</div></td></tr>` : ''}
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function loadEmailConfiguration() {
    const db = admin.firestore();
    const [settingsSnap, secretSnap] = await Promise.all([
        db.collection('settings').doc('main').get(),
        db.collection('systemSecrets').doc('smtp').get(),
    ]);

    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    const secret = secretSnap.exists ? secretSnap.data() : {};
    const host = String(settings.emailSmtpHost || process.env.SMTP_HOST || '').trim();
    const port = Number(settings.emailSmtpPort || process.env.SMTP_PORT || 587);
    const user = String(settings.emailSmtpUser || process.env.SMTP_USER || '').trim();
    const password = String(secret.password || process.env.SMTP_PASSWORD || '');
    const fromEmail = String(settings.emailFromAddress || '').trim();
    const fromName = String(settings.emailFromName || settings.companyName || '').trim();
    const resendKey = process.env.RESEND_API_KEY;
    const resendFrom = process.env.MAIL_FROM;

    return {
        enabled: settings.emailDeliveryEnabled !== false,
        provider: settings.emailProvider || 'auto',
        from: fromEmail ? (fromName ? `${fromName} <${fromEmail}>` : fromEmail) : resendFrom || '',
        replyTo: String(settings.emailReplyTo || '').trim() || undefined,
        bcc: normalizeRecipients(settings.emailBcc || ''),
        signature: String(settings.emailSignature || '').trim(),
        companyName: settings.companyName || '',
        companyEmail: settings.companyEmail || '',
        companyPhone: settings.companyPhone || '',
        companyAddress: settings.companyAddress || '',
        companyWebsite: settings.companyWebsite || '',
        companyLogo: settings.companyLogo || '',
        invoiceLogo: settings.invoiceLogo || '',
        emailLogo: settings.emailLogo || '',
        emailTemplateDesign: settings.emailTemplateDesign || {},
        appUrl: String(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://ymp-erp.web.app').replace(/\/+$/, ''),
        smtp: {
            host,
            port: Number.isFinite(port) ? port : 587,
            secure: settings.emailSmtpSecure === true || (settings.emailSmtpSecure === undefined && port === 465),
            requireTls: settings.emailSmtpRequireTls !== false,
            rejectUnauthorized: settings.emailSmtpRejectUnauthorized !== false,
            user,
            password,
            timeoutMs: Math.max(5, Number(settings.emailSmtpConnectionTimeout) || 20) * 1000,
        },
        resend: {
            apiKey: resendKey,
            from: resendFrom,
        },
    };
}

function smtpReady(config) {
    return Boolean(config.from && config.smtp.host && config.smtp.user && config.smtp.password);
}

function resendReady(config) {
    return Boolean(config.resend.apiKey && config.resend.from);
}

function prepareMessage(config, { to, subject, text, html, attachments }) {
    const recipients = normalizeRecipients(to);
    if (!recipients.length) {
        return { error: 'No valid recipients were provided.' };
    }

    let messageText = String(text || '');
    if (config.signature && messageText && !messageText.includes(config.signature)) {
        messageText = `${messageText}\n\n${config.signature}`;
    }

    return {
        recipients,
        message: {
            from: config.from,
            to: recipients,
            bcc: config.bcc.length ? config.bcc : undefined,
            replyTo: config.replyTo,
            subject: String(subject || ''),
            text: messageText || undefined,
            html: html || undefined,
            attachments: normalizeAttachments(attachments),
        },
    };
}

async function sendWithSmtp(config, prepared) {
    const transporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        requireTLS: config.smtp.requireTls,
        auth: config.smtp.user
            ? { user: config.smtp.user, pass: config.smtp.password }
            : undefined,
        tls: { rejectUnauthorized: config.smtp.rejectUnauthorized },
        connectionTimeout: config.smtp.timeoutMs,
        greetingTimeout: config.smtp.timeoutMs,
        socketTimeout: config.smtp.timeoutMs,
    });

    const info = await transporter.sendMail(prepared.message);
    return {
        delivered: true,
        provider: 'smtp',
        recipients: prepared.recipients,
        messageId: info.messageId,
    };
}

async function sendWithResend(config, prepared) {
    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.resend.apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            from: config.resend.from,
            to: prepared.recipients,
            bcc: prepared.message.bcc,
            reply_to: config.replyTo,
            subject: prepared.message.subject,
            text: prepared.message.text,
            ...(prepared.message.html ? { html: prepared.message.html } : {}),
            ...(prepared.message.attachments ? { attachments: prepared.message.attachments } : {}),
        }),
    });

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Resend rejected the email (${response.status}): ${detail.slice(0, 300)}`);
    }

    return {
        delivered: true,
        provider: 'resend',
        recipients: prepared.recipients,
    };
}

async function deliverEmail({ to, subject, text, html, attachments, templateKey, templateData, config: configOverride }) {
    const config = configOverride || await loadEmailConfiguration();

    if (!config.enabled) {
        return {
            delivered: false,
            reason: 'Email delivery is disabled in System Settings → Email & SMTP.',
        };
    }

    const inlineLogo = !html && config.provider !== 'resend' && smtpReady(config)
        ? extractInlineLogo(config)
        : null;
    const finalHtml = html || buildBrandedEmail({
        subject,
        text,
        config,
        templateKey,
        templateData,
        inlineLogoCid: inlineLogo ? inlineLogo.cid : '',
    });
    const messageAttachments = inlineLogo
        ? [...(Array.isArray(attachments) ? attachments : []), inlineLogo.attachment]
        : attachments;
    const prepared = prepareMessage(config, { to, subject, text, html: finalHtml, attachments: messageAttachments });
    if (prepared.error) {
        return { delivered: false, reason: prepared.error };
    }

    if (!config.from) {
        return {
            delivered: false,
            reason: 'No From address is configured. Add one in System Settings → Email & SMTP.',
        };
    }

    const errors = [];

    if (config.provider !== 'resend' && smtpReady(config)) {
        try {
            return await sendWithSmtp(config, prepared);
        } catch (error) {
            errors.push(`SMTP delivery failed: ${error.message}`);
            if (config.provider === 'smtp') {
                return { delivered: false, reason: errors.join(' ') };
            }
        }
    }

    if (config.provider === 'resend' || (config.provider === 'auto' && resendReady(config))) {
        if (!resendReady(config)) {
            return {
                delivered: false,
                reason: 'Resend is selected but RESEND_API_KEY and MAIL_FROM are not configured.',
            };
        }
        try {
            return await sendWithResend(config, prepared);
        } catch (error) {
            errors.push(`Resend delivery failed: ${error.message}`);
        }
    }

    if (!smtpReady(config) && config.provider === 'smtp') {
        return {
            delivered: false,
            reason: 'SMTP is selected but the host, username, password, or From address is missing.',
        };
    }

    return {
        delivered: false,
        reason: errors.length
            ? errors.join(' ')
            : 'Email is not configured. Add SMTP credentials in System Settings → Email & SMTP.',
    };
}

module.exports = { buildBrandedEmail, deliverEmail, extractInlineLogo, renderTemplate };
