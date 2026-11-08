import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
    buildReminderTemplateData,
    dateKeyInTimeZone,
    getInvoiceBalance,
    isInvoiceEligibleForReminder,
} = require('../../functions/payment-reminder-logic.js');

const now = new Date('2026-11-08T01:00:00.000Z'); // 09:00 Asia/Manila
const todayKey = '2026-11-08';

function invoice(overrides = {}) {
    return {
        id: 'INV-2026-001',
        customerName: 'Acme Manufacturing',
        status: 'Sent',
        dueDate: '2026-11-01',
        totalAmount: 1000,
        vat: 120,
        payments: [],
        ...overrides,
    };
}

describe('scheduled payment reminder eligibility', () => {
    it('uses the Manila calendar date for the daily sweep', () => {
        expect(dateKeyInTimeZone(now, 'Asia/Manila')).toBe(todayKey);
        expect(dateKeyInTimeZone(new Date('2026-11-07T16:30:00.000Z'), 'Asia/Manila')).toBe(todayKey);
    });

    it('selects only past-due invoices with an outstanding balance', () => {
        expect(isInvoiceEligibleForReminder(invoice(), { todayKey, nowMs: now.getTime() })).toBe(true);
        expect(isInvoiceEligibleForReminder(invoice({ dueDate: '2026-11-08' }), { todayKey, nowMs: now.getTime() })).toBe(false);
        expect(isInvoiceEligibleForReminder(invoice({ dueDate: '2026-11-20' }), { todayKey, nowMs: now.getTime() })).toBe(false);
        expect(isInvoiceEligibleForReminder(invoice({ payments: [{ amount: 1120 }] }), { todayKey, nowMs: now.getTime() })).toBe(false);
    });

    it('skips paid, draft, cancelled, and invalid-due-date invoices', () => {
        for (const status of ['Paid', 'Draft', 'Cancelled']) {
            expect(isInvoiceEligibleForReminder(invoice({ status }), { todayKey, nowMs: now.getTime() })).toBe(false);
        }
        expect(isInvoiceEligibleForReminder(invoice({ dueDate: 'not-a-date' }), { todayKey, nowMs: now.getTime() })).toBe(false);
    });

    it('honors the seven-day reminder cooldown', () => {
        expect(isInvoiceEligibleForReminder(invoice({
            lastReminderAt: new Date('2026-11-03T00:00:00.000Z'),
        }), { todayKey, nowMs: now.getTime() })).toBe(false);
        expect(isInvoiceEligibleForReminder(invoice({
            lastReminderAt: new Date('2026-10-30T00:00:00.000Z'),
        }), { todayKey, nowMs: now.getTime() })).toBe(true);
    });

    it('falls back to total plus VAT and formats reminder data', () => {
        const source = invoice();
        expect(getInvoiceBalance(source)).toBe(1120);
        expect(buildReminderTemplateData({
            invoice: source,
            settings: { companyName: 'Yamashita ERP', companyEmail: 'billing@example.com' },
            todayKey,
        })).toEqual({
            customerName: 'Acme Manufacturing',
            invoiceNumber: 'INV-2026-001',
            currency: 'PHP',
            balanceDue: '1,120.00',
            dueDate: 'November 1, 2026',
            daysOverdue: '7',
            companyName: 'Yamashita ERP',
            companyEmail: 'billing@example.com',
        });
    });
});