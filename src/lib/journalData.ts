
export interface JournalSplit {
    id: number;
    accountId: string;
    debit: number;
    credit: number;
    description: string;
}

export interface JournalEntry {
    id: string;
    journalNumber: string;
    date: string; // YYYY-MM-DD
    endDate?: string; // YYYY-MM-DD
    reference?: string;
    description: string;
    splits: JournalSplit[];
}
