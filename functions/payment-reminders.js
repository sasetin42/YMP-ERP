/**
 * Scheduled overdue-invoice reminders.
 *
 * Runs once a day at 09:00 Asia/Manila. It only considers invoices that are
 * past due, still have a balance, are not drafts/cancelled/paid, and have not
 * received any reminder in the configured cooldown window.
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { deliverEmail, renderTemplate } = require('./mailer');
const {
    buildReminderTemplateData,
    dateKeyInTimeZone,
    getInvoiceBalance,
    isInvoiceEligibleForReminder,
} = require('./payment-reminder-logic');

const TIME_ZONE = 'Asia/Manila';
const DEFAULT_INTERVAL_DAYS = 7;
const TEMPLATE_KEY = 'payment-reminder';

function fallbackEmail(data) {
    return {
        subject: `Friendly reminder: invoice ${data.invoiceNumber} is due`,
        body: [
            `Dear ${data.customerName},`,
            '',
            `This is a friendly reminder that invoice ${data.invoiceNumber} has an outstanding balance of ${data.currency} ${data.balanceDue}, due on ${data.dueDate}.`,
            '',
            `${data.daysOverdue} day(s) have passed since the due date. If payment has already been sent, please disregard this notice and reply with your payment reference so we can update our records.`,
            '',
            'Thank you,',
            data.companyName,
            data.companyEmail,
        ].join('\n'),
    };
}

function resolveEmail(settings, data) {
    const template = settings.emailTemplates?.[TEMPLATE_KEY];
    if (template && template.enabled === false) return null;
    if (!template || !template.subject || !template.body) return fallbackEmail(data);
    return {
        subject: renderTemplate(template.subject, data),
        body: renderTemplate(template.body, data),
    };
}

function findCustomer(invoice, clientsById, clientsByName) {
    if (invoice.customerId && clientsById.has(invoice.customerId)) return clientsById.get(invoice.customerId);
    return clientsByName.get(String(invoice.customerName || '').trim().toLowerCase()) || null;
}

function validEmail(value) {
    const email = String(value || '').trim();
    return email.includes('@') ? email : '';
}

async function sendScheduledPaymentReminders({
    db = admin.firestore(),
    now = new Date(),
    dryRun = false,
    limit = 100,
} = {}) {
    const settingsSnap = await db.collection('settings').doc('main').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : {};

    if (settings.emailDeliveryEnabled === false) {
        return { status: 'email-disabled', candidates: 0, sent: 0, skipped: 0, failed: 0 };
    }
    if (settings.paymentReminderAutomationEnabled === false) {
        return { status: 'automation-disabled', candidates: 0, sent: 0, skipped: 0, failed: 0 };
    }
    if (settings.emailTemplates?.[TEMPLATE_KEY]?.enabled === false) {
        return { status: 'template-disabled', candidates: 0, sent: 0, skipped: 0, failed: 0 };
    }

    const [invoicesSnap, clientsSnap] = await Promise.all([
        db.collection('invoices').get(),
        db.collection('clients').get(),
    ]);
    const clients = clientsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const clientsById = new Map(clients.map((client) => [client.id, client]));
    const clientsByName = new Map(
        clients.map((client) => [String(client.companyName || '').trim().toLowerCase(), client]),
    );
    const todayKey = dateKeyInTimeZone(now, TIME_ZONE);
    const intervalDays = Math.max(1, Math.min(90, Number(settings.paymentReminderIntervalDays) || DEFAULT_INTERVAL_DAYS));
    const invoiceDocs = invoicesSnap.docs;
    const candidates = invoiceDocs
        .map((doc) => ({ doc, invoice: { id: doc.id, ...doc.data() } }))
        .filter(({ invoice }) => isInvoiceEligibleForReminder(invoice, {
            todayKey,
            intervalDays,
            nowMs: now.getTime(),
        }));

    const results = [];
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const { doc, invoice } of candidates.slice(0, limit)) {
        const customer = findCustomer(invoice, clientsById, clientsByName);
        const to = validEmail(customer?.email);
        if (!to) {
            skipped += 1;
            results.push({ invoice: invoice.id, status: 'skipped', reason: 'missing customer email' });
            continue;
        }

        const templateData = buildReminderTemplateData({ invoice, settings, customer, todayKey });
        const email = resolveEmail(settings, templateData);
        if (!email) {
            skipped += 1;
            results.push({ invoice: invoice.id, status: 'skipped', reason: 'template disabled' });
            continue;
        }

        if (dryRun) {
            skipped += 1;
            results.push({ invoice: invoice.id, status: 'would-send', balance: getInvoiceBalance(invoice) });
            continue;
        }

        try {
            const delivery = await deliverEmail({
                to,
                subject: email.subject,
                text: email.body,
                templateKey: TEMPLATE_KEY,
                templateData,
            });

            if (!delivery.delivered) {
                failed += 1;
                results.push({ invoice: invoice.id, status: 'failed', reason: delivery.reason || 'delivery failed' });
                continue;
            }

            await doc.ref.set({
                lastReminderAt: admin.firestore.FieldValue.serverTimestamp(),
                lastReminderType: 'automatic',
                lastReminderProvider: delivery.provider || null,
            }, { merge: true });

            sent += 1;
            results.push({ invoice: invoice.id, status: 'sent', provider: delivery.provider || null });

            await db.collection('securityLogs').add({
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                event: 'Automated payment reminder',
                user: 'System',
                ip: 'N/A',
                status: 'Success',
                details: `Reminder sent for ${invoice.id} via ${delivery.provider || 'provider'}.`,
            }).catch((error) => console.error('[sendOverduePaymentReminders] Could not write security log', error));
        } catch (error) {
            failed += 1;
            results.push({ invoice: invoice.id, status: 'failed', reason: String(error.message || error).slice(0, 300) });
        }
    }

    return {
        status: 'ok',
        todayKey,
        candidates: candidates.length,
        examined: Math.min(candidates.length, limit),
        sent,
        skipped,
        failed,
        dryRun,
        results,
    };
}

exports.sendScheduledPaymentReminders = sendScheduledPaymentReminders;

exports.sendOverduePaymentReminders = onSchedule(
    {
        schedule: '0 9 * * *',
        timeZone: TIME_ZONE,
        timeoutSeconds: 540,
        memory: '512MiB',
        maxInstances: 1,
        retryCount: 1,
    },
    async () => {
        const result = await sendScheduledPaymentReminders();
        console.log('[sendOverduePaymentReminders]', JSON.stringify(result));
    },
);