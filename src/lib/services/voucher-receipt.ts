import { writeBatchOperation, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import type { JournalSplit } from '@/lib/journalData';
import type { Account } from '@/lib/chartOfAccountsData';
import { getDb } from '@/lib/firebase/config';
import { collection, getDocs, doc } from 'firebase/firestore';

export interface CheckVoucher {
    id: string;
    voucherNumber: string;
    date: string;
    payee: string;
    checkNumber: string;
    checkDate: string;
    bankName: string;
    description: string;
    totalAmount: number;
    splits: JournalSplit[];
    journalEntryId?: string;
}

export interface OfficialReceipt {
    id: string;
    receiptNumber: string;
    date: string;
    receivedFrom: string;
    paymentMethod: 'Cash' | 'Check' | 'Bank Transfer' | 'Other';
    referenceNumber?: string;
    description: string;
    totalAmount: number;
    splits: JournalSplit[];
    journalEntryId?: string;
}

const calculateChange = (split: JournalSplit, acc: Account) => {
    if (['Asset', 'General & Admin Expenses', 'Cost of Sales'].includes(acc.type)) {
        return (split.debit || 0) - (split.credit || 0);
    }
    return (split.credit || 0) - (split.debit || 0);
};

export const voucherReceiptService = {
    /**
     * Sequential numbering helper
     */
    generateNextNumber(items: any[], prefix: string): string {
        const lastNumber = (items || []).reduce((max, item) => {
            const numField = item.voucherNumber || item.receiptNumber;
            if (numField && numField.startsWith(prefix)) {
                const numPart = numField.substring(prefix.length);
                const num = parseInt(numPart, 10);
                return isNaN(num) ? max : Math.max(max, num);
            }
            return max;
        }, 0);
        return `${prefix}${String(lastNumber + 1).padStart(5, '0')}`;
    },

    /**
     * Create or update Check Voucher and its linked Journal Entry
     */
    async saveCheckVoucher(
        voucher: Omit<CheckVoucher, 'id'> & { id?: string },
        accounts: Account[],
        originalVoucher?: CheckVoucher
    ): Promise<void> {
        // Validate double-entry balance
        if (!voucher.splits || voucher.splits.length === 0) {
            throw new Error("Check voucher must have at least one split/line item.");
        }
        const totalDebits = voucher.splits.reduce((sum, split) => sum + (split.debit || 0), 0);
        const totalCredits = voucher.splits.reduce((sum, split) => sum + (split.credit || 0), 0);
        if (Math.abs(totalDebits - totalCredits) >= 0.01) {
            throw new Error(`Double-entry unbalanced: Total debits (${totalDebits.toFixed(2)}) must equal total credits (${totalCredits.toFixed(2)}).`);
        }

        const db = getDb();
        const accountUpdates = new Map<string, number>();

        // Revert original splits if updating
        if (originalVoucher) {
            originalVoucher.splits.forEach(split => {
                if (!split.accountId) return;
                const acc = accounts.find(a => a.id === split.accountId);
                if (!acc) return;
                const change = calculateChange(split, acc);
                accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
            });
        }

        // Apply new splits
        voucher.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;
            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) + change);
        });

        await writeBatchOperation(async (batch) => {
            let journalEntryId = voucher.journalEntryId;

            // 1. Save or update Journal Entry first
            const journalPayload = {
                journalNumber: voucher.voucherNumber,
                date: voucher.date,
                reference: `Check No: ${voucher.checkNumber}`,
                description: `Check Voucher: ${voucher.description} (Payee: ${voucher.payee})`,
                splits: voucher.splits,
            };

            if (journalEntryId) {
                // Update Journal Entry
                updateDocument('journalEntries', journalEntryId, journalPayload, batch);
            } else {
                // Create new Journal Entry
                const journalRef = doc(collection(db, 'journalEntries'));
                journalEntryId = journalRef.id;
                batch.set(journalRef, journalPayload);
            }

            // 2. Save Check Voucher with reference to the Journal Entry
            const voucherPayload = {
                ...voucher,
                journalEntryId,
            };

            if (voucher.id) {
                const { id, ...dataToUpdate } = voucherPayload;
                updateDocument('checkVouchers', id as string, dataToUpdate, batch);
            } else {
                const voucherRef = doc(collection(db, 'checkVouchers'));
                batch.set(voucherRef, voucherPayload);
            }

            // 3. Update Account Balances
            accountUpdates.forEach((change, accountId) => {
                if (change === 0) return;
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    },

    /**
     * Delete Check Voucher and reverse balances
     */
    async deleteCheckVoucher(voucher: CheckVoucher, accounts: Account[]): Promise<void> {
        const accountUpdates = new Map<string, number>();

        // Revert splits
        voucher.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;
            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
        });

        await writeBatchOperation(async (batch) => {
            deleteDocument('checkVouchers', voucher.id, batch);
            if (voucher.journalEntryId) {
                deleteDocument('journalEntries', voucher.journalEntryId, batch);
            }

            accountUpdates.forEach((change, accountId) => {
                if (change === 0) return;
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    },

    /**
     * Create or update Official Receipt and its linked Journal Entry
     */
    async saveOfficialReceipt(
        receipt: Omit<OfficialReceipt, 'id'> & { id?: string },
        accounts: Account[],
        originalReceipt?: OfficialReceipt
    ): Promise<void> {
        // Validate double-entry balance
        if (!receipt.splits || receipt.splits.length === 0) {
            throw new Error("Official receipt must have at least one split/line item.");
        }
        const totalDebits = receipt.splits.reduce((sum, split) => sum + (split.debit || 0), 0);
        const totalCredits = receipt.splits.reduce((sum, split) => sum + (split.credit || 0), 0);
        if (Math.abs(totalDebits - totalCredits) >= 0.01) {
            throw new Error(`Double-entry unbalanced: Total debits (${totalDebits.toFixed(2)}) must equal total credits (${totalCredits.toFixed(2)}).`);
        }

        const db = getDb();
        const accountUpdates = new Map<string, number>();

        // Revert original splits if updating
        if (originalReceipt) {
            originalReceipt.splits.forEach(split => {
                if (!split.accountId) return;
                const acc = accounts.find(a => a.id === split.accountId);
                if (!acc) return;
                const change = calculateChange(split, acc);
                accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
            });
        }

        // Apply new splits
        receipt.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;
            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) + change);
        });

        await writeBatchOperation(async (batch) => {
            let journalEntryId = receipt.journalEntryId;

            // 1. Save or update Journal Entry first
            const journalPayload = {
                journalNumber: receipt.receiptNumber,
                date: receipt.date,
                reference: receipt.referenceNumber || 'N/A',
                description: `Official Receipt: ${receipt.description} (Received From: ${receipt.receivedFrom})`,
                splits: receipt.splits,
            };

            if (journalEntryId) {
                updateDocument('journalEntries', journalEntryId, journalPayload, batch);
            } else {
                const journalRef = doc(collection(db, 'journalEntries'));
                journalEntryId = journalRef.id;
                batch.set(journalRef, journalPayload);
            }

            // 2. Save Official Receipt
            const receiptPayload = {
                ...receipt,
                journalEntryId,
            };

            if (receipt.id) {
                const { id, ...dataToUpdate } = receiptPayload;
                updateDocument('officialReceipts', id as string, dataToUpdate, batch);
            } else {
                const receiptRef = doc(collection(db, 'officialReceipts'));
                batch.set(receiptRef, receiptPayload);
            }

            // 3. Update Account Balances
            accountUpdates.forEach((change, accountId) => {
                if (change === 0) return;
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    },

    /**
     * Delete Official Receipt and reverse balances
     */
    async deleteOfficialReceipt(receipt: OfficialReceipt, accounts: Account[]): Promise<void> {
        const accountUpdates = new Map<string, number>();

        // Revert splits
        receipt.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;
            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
        });

        await writeBatchOperation(async (batch) => {
            deleteDocument('officialReceipts', receipt.id, batch);
            if (receipt.journalEntryId) {
                deleteDocument('journalEntries', receipt.journalEntryId, batch);
            }

            accountUpdates.forEach((change, accountId) => {
                if (change === 0) return;
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    }
};
