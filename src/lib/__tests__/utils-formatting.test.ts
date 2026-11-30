import { describe, it, expect } from 'vitest';
import { formatAmount, formatCurrency } from '../utils';

describe('formatAmount', () => {
  it('formats standard positive numbers with comma separators and 2 decimal places by default', () => {
    expect(formatAmount(1000)).toBe('1,000.00');
    expect(formatAmount(1000000)).toBe('1,000,000.00');
    expect(formatAmount(25.5)).toBe('25.50');
    expect(formatAmount(1234.567)).toBe('1,234.57');
  });

  it('handles numbers with existing decimals correctly', () => {
    expect(formatAmount(1234.5)).toBe('1,234.50');
    expect(formatAmount('1234.5')).toBe('1,234.50');
    expect(formatAmount('1234.50')).toBe('1,234.50');
  });

  it('handles strings with existing commas properly', () => {
    expect(formatAmount('1,000.50')).toBe('1,000.50');
    expect(formatAmount(' 2,500 ')).toBe('2,500.00');
  });

  it('handles zero and small numbers', () => {
    expect(formatAmount(0)).toBe('0.00');
    expect(formatAmount('0')).toBe('0.00');
    expect(formatAmount(0.05)).toBe('0.05');
  });

  it('handles null, undefined, empty string, and NaN values with fallback', () => {
    expect(formatAmount(null)).toBe('0.00');
    expect(formatAmount(undefined)).toBe('0.00');
    expect(formatAmount('')).toBe('0.00');
    expect(formatAmount('abc')).toBe('0.00');
    expect(formatAmount(NaN)).toBe('0.00');
    expect(formatAmount(null, { fallback: '-' })).toBe('-');
    expect(formatAmount('invalid', { fallback: 'N/A' })).toBe('N/A');
  });

  it('supports custom decimal options', () => {
    expect(formatAmount(1234.5678, { decimals: 3 })).toBe('1,234.568');
    expect(formatAmount(100, { decimals: 0 })).toBe('100');
    expect(formatAmount(1234.5, { decimals: 4 })).toBe('1,234.5000');
  });

  it('handles negative numbers', () => {
    expect(formatAmount(-1250)).toBe('-1,250.00');
    expect(formatAmount('-1,250.5')).toBe('-1,250.50');
  });
});

describe('formatCurrency', () => {
  it('formats standard positive numbers with Philippine peso symbol by default', () => {
    expect(formatCurrency(1000)).toBe('₱1,000.00');
    expect(formatCurrency(1000000)).toBe('₱1,000,000.00');
    expect(formatCurrency(25.5)).toBe('₱25.50');
  });

  it('handles numbers with existing decimals correctly', () => {
    expect(formatCurrency(1234.5)).toBe('₱1,234.50');
    expect(formatCurrency('1234.5')).toBe('₱1,234.50');
  });

  it('handles strings with existing commas properly', () => {
    expect(formatCurrency('1,250.75')).toBe('₱1,250.75');
  });

  it('handles zero and small numbers', () => {
    expect(formatCurrency(0)).toBe('₱0.00');
    expect(formatCurrency('0')).toBe('₱0.00');
    expect(formatCurrency(0.5)).toBe('₱0.50');
  });

  it('handles null, undefined, empty string, and NaN values with fallback', () => {
    expect(formatCurrency(null)).toBe('₱0.00');
    expect(formatCurrency(undefined)).toBe('₱0.00');
    expect(formatCurrency('')).toBe('₱0.00');
    expect(formatCurrency('invalid')).toBe('₱0.00');
    expect(formatCurrency(NaN)).toBe('₱0.00');
    expect(formatCurrency(null, { fallback: '—' })).toBe('—');
  });

  it('formats negative numbers with default prefix (-₱1,250.00)', () => {
    expect(formatCurrency(-1250)).toBe('-₱1,250.00');
    expect(formatCurrency('-1250.50')).toBe('-₱1,250.50');
  });

  it('formats negative numbers with accounting format when accountingNegative is true ((₱1,250.00))', () => {
    expect(formatCurrency(-1250, { accountingNegative: true })).toBe('(₱1,250.00)');
    expect(formatCurrency('-1250.50', { accountingNegative: true })).toBe('(₱1,250.50)');
  });

  it('supports custom symbol and decimals', () => {
    expect(formatCurrency(1250.456, { symbol: '$', decimals: 3 })).toBe('$1,250.456');
    expect(formatCurrency(1250, { symbol: 'USD ' })).toBe('USD 1,250.00');
    expect(formatCurrency(500, { decimals: 0 })).toBe('₱500');
  });
});
