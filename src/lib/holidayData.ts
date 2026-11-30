export type HolidayType = 'Regular' | 'Special Non-working' | 'Company Holiday';

export interface Holiday {
    id: string;
    date: string; // YYYY-MM-DD
    name: string;
    type: HolidayType;
    /** Optional note shown in the calendar (reason, proclamation number, …). */
    description?: string;
}

/** Payroll answer to "what kind of holiday is this?". */
export type HolidayKind = 'regular' | 'special' | 'company';

/**
 * Resolves a stored holiday type to the three payroll kinds.
 *
 * Older records only carry `Regular` / `Special Non-working`, and some imported
 * rows use longer names ("Regular Holiday", "Special (Non-Working)"). Anything
 * that is not Regular or Company is treated as a special non-working day.
 */
export function resolveHolidayKind(type?: string | null): HolidayKind | null {
    const value = String(type ?? '').trim().toLowerCase();
    if (!value) return null;
    if (value.startsWith('regular')) return 'regular';
    if (value.startsWith('company')) return 'company';
    return 'special';
}

/** Compact label used in badges and payslip lines. */
export function holidayTypeShortLabel(type?: string | null): string {
    const kind = resolveHolidayKind(type);
    if (kind === 'regular') return 'Regular';
    if (kind === 'company') return 'Company';
    if (kind === 'special') return 'Special';
    return 'Holiday';
}
