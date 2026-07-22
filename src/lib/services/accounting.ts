import { writeBatchOperation, addDocument, updateDocument, deleteDocument, setDocument } from '@/lib/firestore';
import type { JournalEntry, JournalSplit } from '@/lib/journalData';
import type { Account } from '@/lib/chartOfAccountsData';
import { getDb } from '@/lib/firebase/config';
import { collection, getDocs, query, where, limit } from 'firebase/firestore';

/**
 * Calculates the balance change for an account based on its type and whether it's a debit or credit.
 */
const calculateChange = (split: JournalSplit, acc: Account) => {
    // Asset & Expense accounts increase with debits (positive change) and decrease with credits (negative change).
    if (['Asset', 'General & Admin Expenses', 'Cost of Sales'].includes(acc.type)) {
        return (split.debit || 0) - (split.credit || 0);
    }
    // Liability, Capital (Equity), and Revenue accounts increase with credits and decrease with debits.
    return (split.credit || 0) - (split.debit || 0);
};

export const accountingService = {
    /**
     * Records a new journal entry or updates an existing one, updating affected account balances atomically.
     */
    async recordJournalEntry(
        entryData: Omit<JournalEntry, 'id'> & { id?: string },
        accounts: Account[],
        originalEntry?: JournalEntry
    ): Promise<void> {
        // Validate double-entry balance
        if (!entryData.splits || entryData.splits.length === 0) {
            throw new Error("Journal entry must have at least one split/line item.");
        }
        const totalDebits = entryData.splits.reduce((sum, split) => sum + (split.debit || 0), 0);
        const totalCredits = entryData.splits.reduce((sum, split) => sum + (split.credit || 0), 0);
        if (Math.abs(totalDebits - totalCredits) >= 0.01) {
            throw new Error(`Double-entry unbalanced: Total debits (${totalDebits.toFixed(2)}) must equal total credits (${totalCredits.toFixed(2)}).`);
        }

        const accountUpdates = new Map<string, number>();

        // 1. If it's an edit (originalEntry exists), first REVERSE the impact of the old entry
        if (originalEntry) {
            originalEntry.splits.forEach(split => {
                if (!split.accountId) return;
                const acc = accounts.find(a => a.id === split.accountId);
                if (!acc) return;

                // Subtract the original change to revert
                const change = calculateChange(split, acc);
                accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
            });
        }

        // 2. Apply the impact of the new/updated entry
        entryData.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;

            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) + change);
        });

        // 2.5 Bubble up the changes to parents
        const finalUpdates = new Map<string, number>();
        accountUpdates.forEach((change, accountId) => {
            if (change === 0) return;
            
            // Add to itself
            finalUpdates.set(accountId, (finalUpdates.get(accountId) || 0) + change);

            // Bubble up to ancestors
            let currentAcc = accounts.find(a => a.id === accountId);
            let currentParentId = currentAcc?.parentId;
            const visited = new Set<string>();

            while (currentParentId && !visited.has(currentParentId)) {
                visited.add(currentParentId);
                finalUpdates.set(currentParentId, (finalUpdates.get(currentParentId) || 0) + change);
                
                const parentAcc = accounts.find(a => a.id === currentParentId);
                if (parentAcc) {
                    currentParentId = parentAcc.parentId;
                } else {
                    break;
                }
            }
        });

        // 3. Execute batch write: Save Entry + Update Accounts
        await writeBatchOperation(async (batch) => {
            if (entryData.id) {
                // Use setDocument instead of updateDocument to safely handle creation or update
                const { id, ...dataToUpdate } = entryData;
                setDocument('journalEntries', id, dataToUpdate, batch);
            } else {
                // Create new
                addDocument('journalEntries', entryData, batch);
            }

            // Update Account Balances
            finalUpdates.forEach((change, accountId) => {
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    },

    /**
     * Deletes a journal entry and reverses its impact on account balances.
     */
    async deleteJournalEntry(entry: JournalEntry, accounts: Account[]): Promise<void> {
        const accountUpdates = new Map<string, number>();

        // Calculate reversal (subtract the impact)
        entry.splits.forEach(split => {
            if (!split.accountId) return;
            const acc = accounts.find(a => a.id === split.accountId);
            if (!acc) return;

            const change = calculateChange(split, acc);
            accountUpdates.set(split.accountId, (accountUpdates.get(split.accountId) || 0) - change);
        });

        const finalUpdates = new Map<string, number>();
        accountUpdates.forEach((change, accountId) => {
            if (change === 0) return;
            
            finalUpdates.set(accountId, (finalUpdates.get(accountId) || 0) + change);

            let currentAcc = accounts.find(a => a.id === accountId);
            let currentParentId = currentAcc?.parentId;
            const visited = new Set<string>();

            while (currentParentId && !visited.has(currentParentId)) {
                visited.add(currentParentId);
                finalUpdates.set(currentParentId, (finalUpdates.get(currentParentId) || 0) + change);
                
                const parentAcc = accounts.find(a => a.id === currentParentId);
                if (parentAcc) {
                    currentParentId = parentAcc.parentId;
                } else {
                    break;
                }
            }
        });

        await writeBatchOperation(async (batch) => {
            deleteDocument('journalEntries', entry.id, batch);

            finalUpdates.forEach((change, accountId) => {
                const acc = accounts.find(a => a.id === accountId);
                if (acc) {
                    const newBalance = (acc.balance || 0) + change;
                    updateDocument('accounts', accountId, { balance: newBalance }, batch);
                }
            });
        });
    },

    /**
     * Checks if an account can be safely deleted.
     * Throws an error if the account is used in any transactions.
     */
    async validateAccountDeletion(accountId: string): Promise<boolean> {
        const db = getDb();

        // 1. Check Journal Entries
        const journalRef = collection(db, 'journalEntries');
        const snapshot = await getDocs(journalRef);

        const journalUsageCount = snapshot.docs.filter(doc => {
            const data = doc.data() as JournalEntry;
            return data.splits && data.splits.some(split => split.accountId === accountId);
        }).length;

        if (journalUsageCount > 0) {
            throw new Error(`Cannot delete account: It is used in ${journalUsageCount} journal entry(s).`);
        }

        // 2. Check Check Vouchers
        const cvRef = collection(db, 'checkVouchers');
        const cvSnapshot = await getDocs(cvRef);
        const cvUsageCount = cvSnapshot.docs.filter(doc => {
            const data = doc.data() as any;
            return data.splits && data.splits.some((split: any) => split.accountId === accountId);
        }).length;

        if (cvUsageCount > 0) {
            throw new Error(`Cannot delete account: It is used in ${cvUsageCount} check voucher(s).`);
        }

        // 3. Check Official Receipts
        const orRef = collection(db, 'officialReceipts');
        const orSnapshot = await getDocs(orRef);
        const orUsageCount = orSnapshot.docs.filter(doc => {
            const data = doc.data() as any;
            return data.splits && data.splits.some((split: any) => split.accountId === accountId);
        }).length;

        if (orUsageCount > 0) {
            throw new Error(`Cannot delete account: It is used in ${orUsageCount} official receipt(s).`);
        }

        return true;
    },

    /**
     * Reconciles the balance of all accounts against the sum of all journal entry splits.
     * Returns an array of discrepancies found.
     */
    async reconcileBalances(accounts: Account[]): Promise<{ accountId: string; accountName: string; currentBalance: number; calculatedBalance: number }[]> {
        const db = getDb();
        const journalRef = collection(db, 'journalEntries');
        const snapshot = await getDocs(journalRef);
        const journalEntries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as JournalEntry);

        const calculatedBalances = new Map<string, number>();

        // Initialize all accounts to 0
        accounts.forEach(acc => {
            calculatedBalances.set(acc.id, 0);
        });

        // Sum up the splits
        journalEntries.forEach(entry => {
            entry.splits.forEach(split => {
                if (!split.accountId) return;
                const acc = accounts.find(a => a.id === split.accountId);
                if (!acc) return;
                
                const change = calculateChange(split, acc);
                calculatedBalances.set(split.accountId, (calculatedBalances.get(split.accountId) || 0) + change);
            });
        });

        // Roll up balances to parent accounts
        const rolledUpBalances = new Map<string, number>();
        for (const [id, bal] of calculatedBalances.entries()) {
            rolledUpBalances.set(id, bal);
        }

        accounts.forEach(acc => {
            const individualBalance = calculatedBalances.get(acc.id) || 0;
            if (individualBalance === 0) return;

            let currentParentId = acc.parentId;
            const visited = new Set<string>();
            while (currentParentId && !visited.has(currentParentId)) {
                visited.add(currentParentId);
                const currentVal = rolledUpBalances.get(currentParentId) || 0;
                rolledUpBalances.set(currentParentId, currentVal + individualBalance);

                const parentAcc = accounts.find(a => a.id === currentParentId);
                if (parentAcc) {
                    currentParentId = parentAcc.parentId;
                } else {
                    break;
                }
            }
        });

        const discrepancies: { accountId: string; accountName: string; currentBalance: number; calculatedBalance: number }[] = [];

        accounts.forEach(acc => {
            const current = acc.balance || 0;
            const calculated = rolledUpBalances.get(acc.id) || 0;
            const currentRounded = Math.round(current * 100) / 100;
            const calculatedRounded = Math.round(calculated * 100) / 100;

            if (Math.abs(currentRounded - calculatedRounded) >= 0.01) {
                discrepancies.push({
                    accountId: acc.id,
                    accountName: acc.name,
                    currentBalance: current,
                    calculatedBalance: calculated
                });
            }
        });

        return discrepancies;
    },

    /**
     * Fixes the balances of accounts that have discrepancies.
     */
    async fixBalances(discrepancies: { accountId: string; calculatedBalance: number }[]): Promise<void> {
        await writeBatchOperation(async (batch) => {
            discrepancies.forEach(d => {
                updateDocument('accounts', d.accountId, { balance: d.calculatedBalance }, batch);
            });
        });
    }
};
