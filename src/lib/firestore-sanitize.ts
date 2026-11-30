/**
 * Recursively removes undefined values from an object or array.
 * Firestore does not support undefined values.
 *
 * Kept dependency-free so write helpers and their tests can use it without
 * pulling in the Firebase app singleton.
 */
export const sanitizeData = (data: any): any => {
  if (Array.isArray(data)) {
    return data.map(v => sanitizeData(v));
  }
  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    return Object.fromEntries(
      Object.entries(data)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [k, sanitizeData(v)])
    );
  }
  return data;
};
