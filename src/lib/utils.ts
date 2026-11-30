import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Safely converts a value that could be a Firestore Timestamp to a JS Date.
 * Handles:
 * - Real Firestore Timestamp objects (with .toDate())
 * - Serialized Timestamp objects (with { seconds, nanoseconds })
 * - Existing Date objects
 * - ISO strings
 */
export function toJSDate(value: any): Date | null {
  if (!value) return null;

  // 1. Real Firestore Timestamp or similar
  if (typeof value.toDate === 'function') {
    return value.toDate();
  }

  // 2. Serialized Firestore Timestamp { seconds, nanoseconds }
  if (typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000 + (value.nanoseconds || 0) / 1000000);
  }

  // 3. Already a Date
  if (value instanceof Date) {
    return value;
  }

  // 4. ISO String or numeric timestamp
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

export interface FormatAmountOptions {
  decimals?: number;
  fallback?: string;
}

/**
 * Formats a numeric value with comma thousand separators and fixed decimal places.
 * Default: 2 decimal places (e.g., 1234.5 -> "1,234.50").
 */
export function formatAmount(
  value: number | string | null | undefined,
  options: FormatAmountOptions = {}
): string {
  const { decimals = 2, fallback = '0.00' } = options;

  if (value === null || value === undefined || value === '') {
    return fallback;
  }

  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());

  if (isNaN(num)) {
    return fallback;
  }

  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export interface FormatCurrencyOptions {
  decimals?: number;
  symbol?: string;
  fallback?: string;
  accountingNegative?: boolean; // if true, -50 becomes "(₱50.00)" instead of "-₱50.00"
}

/**
 * Formats a numeric value as currency with comma thousand separators, fixed 2 decimals, and symbol prefix.
 * Default: "₱" currency symbol and 2 decimals (e.g. 1250 -> "₱1,250.00", -1250 -> "-₱1,250.00").
 */
export function formatCurrency(
  value: number | string | null | undefined,
  options: FormatCurrencyOptions = {}
): string {
  const {
    decimals = 2,
    symbol = '₱',
    fallback = `${symbol}0.00`,
    accountingNegative = false,
  } = options;

  if (value === null || value === undefined || value === '') {
    return fallback;
  }

  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());

  if (isNaN(num)) {
    return fallback;
  }

  const isNegative = num < 0;
  const absFormatted = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (isNegative) {
    if (accountingNegative) {
      return `(${symbol}${absFormatted})`;
    }
    return `-${symbol}${absFormatted}`;
  }

  return `${symbol}${absFormatted}`;
}

/**
 * Formats an employee name cleanly in Title Case (first letter of each word capitalized,
 * extra/leading whitespace collapsed, Unicode letters like Ñ supported, and Roman numeral
 * suffixes like II/III/IV preserved).
 */
export function formatEmployeeName(name?: string | null): string {
  const cleaned = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word) => {
      if (!word) return '';
      if (/^(ii|iii|iv|vi|vii|viii|ix),?$/i.test(word)) {
        return word.toUpperCase();
      }
      return word
        .toLowerCase()
        .replace(/(^|[-'.(])(\p{L})/gu, (_match, prefix, letter) => prefix + letter.toUpperCase());
    })
    .join(' ');
}
