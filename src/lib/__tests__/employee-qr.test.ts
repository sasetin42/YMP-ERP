import { describe, expect, it } from 'vitest';
import {
  findEmployeeByQrCode,
  getEmployeeQrValue,
  getEmployeeQrValues,
  parseEmployeeQrPayload,
} from '../employee-qr';

const employees = [
  {
    id: 'firestore-doc-1',
    employeeId: 'YMP-EMP-001',
    empNo: '001',
    name: 'Maria Dela Cruz',
  },
  {
    id: 'firestore-doc-2',
    employeeId: 'YMP-EMP-002',
    empNo: '002',
    name: 'Cesar Trongcoso',
  },
];

describe('employee QR contract', () => {
  it('uses the printed employee number and preserves leading zeroes', () => {
    expect(getEmployeeQrValue(employees[0])).toBe('001');
    expect(getEmployeeQrValue({ employeeId: 'YMP-EMP-003' })).toBe('YMP-EMP-003');
  });

  it('returns every identifier that can be matched from a badge', () => {
    expect(getEmployeeQrValues(employees[0])).toEqual([
      '001',
      'YMP-EMP-001',
      'firestore-doc-1',
    ]);
  });

  it('resolves the raw employee number printed on current badges', () => {
    expect(findEmployeeByQrCode(employees, '001')).toBe(employees[0]);
  });

  it('resolves the employee ID and normalizes whitespace, case, and punctuation', () => {
    expect(findEmployeeByQrCode(employees, '  ymp-emp-002\n')).toBe(employees[1]);
    expect(findEmployeeByQrCode(employees, 'YMP EMP 002')).toBe(employees[1]);
  });

  it('resolves JSON badge payloads', () => {
    const payload = JSON.stringify({ employeeId: 'YMP-EMP-002' });
    expect(findEmployeeByQrCode(employees, payload)).toBe(employees[1]);
  });

  it('resolves nested JSON badge payloads', () => {
    const payload = JSON.stringify({ employee: { empNo: '001' } });
    expect(findEmployeeByQrCode(employees, payload)).toBe(employees[0]);
  });

  it('resolves URL badge payloads', () => {
    expect(
      findEmployeeByQrCode(
        employees,
        'https://erp.yamashita.example/scan?employeeId=YMP-EMP-002'
      )
    ).toBe(employees[1]);
  });

  it('returns no match for an unknown code', () => {
    expect(findEmployeeByQrCode(employees, 'YMP-EMP-999')).toBeNull();
    expect(findEmployeeByQrCode(employees, '')).toBeNull();
    expect(findEmployeeByQrCode(null, '001')).toBeNull();
    expect(findEmployeeByQrCode(undefined, '001')).toBeNull();
  });

  it('handles hardware barcode gun inputs with CR/LF and spaces', () => {
    expect(findEmployeeByQrCode(employees, '001\r\n')).toBe(employees[0]);
    expect(findEmployeeByQrCode(employees, '\t001\n')).toBe(employees[0]);
    expect(findEmployeeByQrCode(employees, '  YMP-EMP-001  \r')).toBe(employees[0]);
  });

  it('resolves URL badge payloads with various parameter names and hashes', () => {
    expect(
      findEmployeeByQrCode(
        employees,
        'https://erp.yamashita.example/scan?badge=001'
      )
    ).toBe(employees[0]);
    expect(
      findEmployeeByQrCode(
        employees,
        'https://erp.yamashita.example/scan?code=YMP-EMP-002'
      )
    ).toBe(employees[1]);
    expect(
      findEmployeeByQrCode(
        employees,
        'https://erp.yamashita.example/employees#001'
      )
    ).toBe(employees[0]);
    expect(
      findEmployeeByQrCode(
        employees,
        'https://erp.yamashita.example/employees/001'
      )
    ).toBe(employees[0]);
  });

  it('extracts raw and decoded values from a payload', () => {
    expect(parseEmployeeQrPayload('YMP-EMP-001')).toContain('YMP-EMP-001');
    expect(parseEmployeeQrPayload('YMP%2DEMP%2D001')).toContain('YMP-EMP-001');
  });

  it('resolves leading-zero and EMP/YMP prefix variations unambiguously', () => {
    const roster = [
      { id: 'doc-798', employeeId: 'EMP-798', empNo: '798', name: 'Yaneza Padua' },
      { id: 'doc-806', employeeId: 'EMP-806', empNo: '0806', name: 'Jenny Anipan' },
    ];
    expect(findEmployeeByQrCode(roster, '0798')).toBe(roster[0]);
    expect(findEmployeeByQrCode(roster, 'EMP0798')).toBe(roster[0]);
    expect(findEmployeeByQrCode(roster, '806')).toBe(roster[1]);
  });
});
