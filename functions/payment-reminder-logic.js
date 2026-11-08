/**
 * Pure helpers for overdue-invoice reminder selection and rendering.
 * Kept dependency-free so the scheduling rules can be tested without Firebase.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function toDateKey(value) {
    if (!value) return '';
    if (typeof value === 'string') {
        const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) return `${match[1]}-${match[2]}-${match[3]}`;
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
    }
    if (typeof value.toDate === 'function') return toDateKey(value.toDate());
    if (typeof value.seconds === 'number') return toDateKey(new Date(value.seconds * 1000));
    return '';
}

function dateKeyInTimeZone(date, timeZone) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
}

function dayNumber(dateKey) {
    const [year, month, day] = String(dateKey || '').split('-').map(Number);
    if (!year || !month || !day) return NaN;
    return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

function daysBetweenDateKeys(startKey, endKey) {
    const start = dayNumber(startKey);
    const end = dayNumber(endKey);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return end - start;
}

function toMillis(value) {
    if (!value) return 0;
    if (typeof value.toMillis === 'function') return value.toMillis();
    if (typeof value.toDate === 'function') return value.toDate().getTime();
    if (value instanceof Date) return value.getTime();
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
}

function getInvoiceTotal(invoice) {
    const storedGrandTotal = Number(invoice?.grandTotal);
    if (invoice?.grandTotal !== undefined && invoice?.grandTotal !== null && invoice?.grandTotal !== ''
        && Number.isFinite(storedGrandTotal)) {
        return storedGrandTotal;
    }
    return (Number(invoice?.totalAmount) || 0) + (Number(invoice?.vat) || 0);
}

function getInvoiceBalance(invoice) {
    const paid = (Array.isArray(invoice?.payments) ? invoice.payments : [])
        .reduce((sum, payment) => sum + (Number(payment?.amount) || 0), 0);
    return Math.max(0, getInvoiceTotal(invoice) - paid);
}

function isInvoiceEligibleForReminder(invoice, { todayKey, intervalDays = 7, nowMs = Date.now() } = {}) {
    const status = String(invoice?.status || '');
    if (['Draft', 'Cancelled', 'Paid'].includes(status)) return false;

    const dueDate = toDateKey(invoice?.dueDate);
    if (!dueDate || !todayKey || dueDate >= todayKey) return false;
    if (getInvoiceBalance(invoice) <= 0) return false;

    const lastReminder = toMillis(invoice?.lastReminderAt);
    if (lastReminder && nowMs - lastReminder < Math.max(1, Number(intervalDays) || 7) * DAY_MS) return false;

    return true;
}

function formatDateKey(dateKey) {
    const [year, month, day] = String(dateKey || '').split('-').map(Number);
    if (!year || !month || !day) return String(dateKey || '');
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatMoney(value) {
    return (Number(value) || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

function buildReminderTemplateData({ invoice, settings = {}, customer = null, todayKey }) {
    const dueDate = toDateKey(invoice?.dueDate);
    return {
        customerName: invoice?.customerName || customer?.companyName || 'Customer',
        invoiceNumber: invoice?.id || '',
        currency: 'PHP',
        balanceDue: formatMoney(getInvoiceBalance(invoice)),
        dueDate: formatDateKey(dueDate),
        daysOverdue: String(Math.max(1, daysBetweenDateKeys(dueDate, todayKey))),
        companyName: settings.companyName || '',
        companyEmail: settings.companyEmail || '',
    };
}

module.exports = {
    buildReminderTemplateData,
    dateKeyInTimeZone,
    daysBetweenDateKeys,
    formatDateKey,
    formatMoney,
    getInvoiceBalance,
    getInvoiceTotal,
    isInvoiceEligibleForReminder,
    toDateKey,
    toMillis,
};