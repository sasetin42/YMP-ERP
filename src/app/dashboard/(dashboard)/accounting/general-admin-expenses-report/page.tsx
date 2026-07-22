'use client';

import GeneralAdminExpensesReportPage from "./GeneralAdminExpensesReportPage";
import { useCollection } from '@/lib/firestore';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';
import { Loader2 } from 'lucide-react';

export default function Page() {
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: journalEntries, loading: loadingJournal } = useCollection<JournalEntry>('journalEntries');

    if (loadingAccounts || loadingJournal) {
        return (
            <div className="flex items-center justify-center h-screen">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return <GeneralAdminExpensesReportPage accounts={accounts || []} journalEntries={journalEntries || []} />;
}
