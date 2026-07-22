
export interface Holiday {
    id: string;
    date: string; // YYYY-MM-DD
    name: string;
    type: 'Regular' | 'Special Non-working';
}
