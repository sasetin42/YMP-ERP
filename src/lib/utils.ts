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
