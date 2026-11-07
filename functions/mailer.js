/**
 * Transactional email delivery.
 *
 * Configure two Cloud Functions environment variables/secrets:
 *   RESEND_API_KEY  - API key from https://resend.com
 *   MAIL_FROM       - verified sender, e.g. "Yamashita ERP <erp@yamashita.ph>"
 *
 * When either is missing the call reports failure instead of pretending the
 * mail was sent, so the UI and the nightly report can surface it honestly.
 */
async function deliverEmail({ to, subject, text, html, attachments }) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.MAIL_FROM;

    if (!apiKey || !from) {
        return { delivered: false, reason: 'Email is not configured. Set RESEND_API_KEY and MAIL_FROM.' };
    }

    const recipients = (Array.isArray(to) ? to : [to])
        .flatMap((value) => String(value || '').split(/[,;\s]+/))
        .map((value) => value.trim())
        .filter((value) => value.includes('@'));

    if (!recipients.length) {
        return { delivered: false, reason: 'No valid recipients were provided.' };
    }

    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            from,
            to: recipients,
            subject,
            text,
            ...(html ? { html } : {}),
            ...(attachments ? { attachments } : {}),
        }),
    });

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Resend rejected the email (${response.status}): ${detail.slice(0, 300)}`);
    }

    return { delivered: true, recipients };
}

module.exports = { deliverEmail };
