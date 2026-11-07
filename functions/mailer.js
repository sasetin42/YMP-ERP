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
        ...(attachment && attachment.content && !attachment.encoding ? { encoding: 'base64' } : {}),
    }));
}

function renderTemplate(value, data = {}) {
    return String(value || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key) => {
        const replacement = data[key];
        return replacement === undefined || replacement === null ? '' : String(replacement);
    });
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

async function deliverEmail({ to, subject, text, html, attachments }) {
    const config = await loadEmailConfiguration();

    if (!config.enabled) {
        return {
            delivered: false,
            reason: 'Email delivery is disabled in System Settings → Email & SMTP.',
        };
    }

    const prepared = prepareMessage(config, { to, subject, text, html, attachments });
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

module.exports = { deliverEmail, renderTemplate };
