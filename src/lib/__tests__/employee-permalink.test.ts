import { describe, it, expect } from 'vitest';
import { getEmployeeSlug, getEmployeePermalink, matchEmployeeBySlugOrId } from '../employeePermalink';

describe('Employee Permalink & Slug Utilities', () => {
    it('generates a URL slug from inverted names (Last, First Middle)', () => {
        expect(getEmployeeSlug('Alumbres, Glen Lorenzo')).toBe('glen-lorenzo-alumbres');
    });

    it('generates a URL slug from standard names (First Middle Last)', () => {
        expect(getEmployeeSlug('Glen Lorenzo Alumbres')).toBe('glen-lorenzo-alumbres');
        expect(getEmployeeSlug('Juan Dela Cruz')).toBe('juan-dela-cruz');
    });

    it('handles special characters and extra spaces cleanly', () => {
        expect(getEmployeeSlug('  María   Santos-García  ')).toBe('maria-santos-garcia');
    });

    it('falls back to employeeId if name is missing', () => {
        expect(getEmployeeSlug('', 'EMP-1029')).toBe('emp-1029');
    });

    it('builds full permalink path', () => {
        expect(getEmployeePermalink({ name: 'Alumbres, Glen Lorenzo', employeeId: 'EMP-001' }))
            .toBe('/dashboard/employees/glen-lorenzo-alumbres');
    });

    it('matches employee by slug or employeeId', () => {
        const testEmployees = [
            { name: 'Alumbres, Glen Lorenzo', employeeId: 'EMP-001', id: 'doc-1' },
            { name: 'Maria Dela Cruz', employeeId: 'EMP-002', id: 'doc-2' },
        ];

        // By slug
        const match1 = matchEmployeeBySlugOrId(testEmployees, 'glen-lorenzo-alumbres');
        expect(match1?.employeeId).toBe('EMP-001');

        // By employee ID directly
        const match2 = matchEmployeeBySlugOrId(testEmployees, 'EMP-001');
        expect(match2?.name).toBe('Alumbres, Glen Lorenzo');

        // By Firestore doc id
        const match3 = matchEmployeeBySlugOrId(testEmployees, 'doc-2');
        expect(match3?.name).toBe('Maria Dela Cruz');
    });
});
