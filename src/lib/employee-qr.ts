/**
 * Shared employee QR contract.
 *
 * The QR printed from the employee profile uses the employee number first so
 * existing badges keep working. Scanners resolve that value back to an
 * employee through one tolerant lookup shared by camera and hardware scans.
 */

export interface EmployeeQrIdentity {
  id?: string | null;
  employeeId?: string | null;
  empNo?: string | null;
  name?: string | null;
}

const MAX_PAYLOAD_LENGTH = 1024;
const INVISIBLE_CHARACTERS = /[\u200B-\u200D\uFEFF]/g;
const PAYLOAD_KEYS = new Set([
  'employeeid',
  'empno',
  'employeeno',
  'employeenumber',
  'id',
  'code',
  'badge',
  'badgeid',
]);

function cleanValue(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .normalize('NFKC')
    .replace(INVISIBLE_CHARACTERS, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Values embedded in an employee document that may appear in a QR badge. */
export function getEmployeeQrValues(employee: EmployeeQrIdentity | null | undefined): string[] {
  if (!employee) return [];
  const values = [employee.empNo, employee.employeeId, employee.id]
    .map(cleanValue)
    .filter(Boolean);
  return Array.from(new Set(values));
}

/**
 * The value written into an employee's QR code.
 * Prefer the employee number, matching the existing printed badges.
 */
export function getEmployeeQrValue(employee: EmployeeQrIdentity | null | undefined): string {
  return getEmployeeQrValues(employee)[0] || '';
}

function addPayloadCandidate(candidates: Set<string>, value: unknown) {
  const cleaned = cleanValue(value);
  if (!cleaned) return;
  candidates.add(cleaned);
  const decoded = cleanValue(safeDecode(cleaned));
  if (decoded) candidates.add(decoded);
}

function readPayloadObject(candidates: Set<string>, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const record = value as Record<string, unknown>;

  Object.entries(record).forEach(([key, entry]) => {
    if (PAYLOAD_KEYS.has(key.toLowerCase())) {
      addPayloadCandidate(candidates, entry);
    }
  });

  const nestedEmployee = record.employee ?? record.holder ?? record.badgeholder;
  if (nestedEmployee && typeof nestedEmployee === 'object') {
    readPayloadObject(candidates, nestedEmployee);
  }
}

/**
 * Extract possible employee identifiers from a scanned QR payload.
 * Supports the current raw ID, JSON payloads, and URL-based badge payloads.
 */
export function parseEmployeeQrPayload(rawValue: string): string[] {
  const raw = cleanValue(rawValue);
  if (!raw || raw.length > MAX_PAYLOAD_LENGTH) return [];

  const candidates = new Set<string>();
  addPayloadCandidate(candidates, raw);

  const decoded = cleanValue(safeDecode(raw));
  if (decoded && (decoded.startsWith('{') || decoded.startsWith('['))) {
    try {
      const parsed = JSON.parse(decoded);
      if (Array.isArray(parsed)) {
        parsed.forEach((entry) => {
          if (typeof entry === 'string' || typeof entry === 'number') {
            addPayloadCandidate(candidates, entry);
          } else {
            readPayloadObject(candidates, entry);
          }
        });
      } else {
        readPayloadObject(candidates, parsed);
      }
    } catch {
      // Not JSON; the raw/decoded values above are still valid candidates.
    }
  }

  let urlValue = raw;
  if (/^www\./i.test(urlValue)) urlValue = `https://${urlValue}`;

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(urlValue)) {
    try {
      const url = new URL(urlValue);
      url.searchParams.forEach((value, key) => {
        if (PAYLOAD_KEYS.has(key.toLowerCase())) addPayloadCandidate(candidates, value);
      });
      if (url.hash) {
        addPayloadCandidate(candidates, url.hash.replace(/^#/, ''));
      }
      const pathSegments = url.pathname.split('/').filter(Boolean);
      const lastSegment = pathSegments[pathSegments.length - 1];
      if (lastSegment) addPayloadCandidate(candidates, lastSegment);
    } catch {
      // Ignore malformed URLs and keep the plain candidates.
    }
  }

  return Array.from(candidates);
}

/** Case- and punctuation-insensitive form used only for comparison. */
function canonicalQrValue(value: string): string {
  return cleanValue(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Extracts a normalized numeric core for leading-zero / prefix-tolerant matching. */
function numericQrCore(value: string): string | null {
  if (/^\d+$/.test(value)) {
    return value.replace(/^0+/, '') || '0';
  }
  const prefixed = value.match(/^(?:EMP|YMP)(\d+)$/);
  if (prefixed) {
    return prefixed[1].replace(/^0+/, '') || '0';
  }
  return null;
}

/**
 * Resolve a scanned QR payload to an employee using every identifier the
 * employee record exposes. Returns null for unknown or empty badges.
 */
export function findEmployeeByQrCode<T extends EmployeeQrIdentity>(
  employees: T[] | null | undefined,
  rawValue: string
): T | null {
  if (!employees?.length) return null;

  const scannedValues = parseEmployeeQrPayload(rawValue)
    .map(canonicalQrValue)
    .filter(Boolean);

  if (!scannedValues.length) return null;

  // Pass 1: exact canonical match
  for (const employee of employees) {
    const employeeValues = getEmployeeQrValues(employee)
      .map(canonicalQrValue)
      .filter(Boolean);

    if (scannedValues.some((scanned) => employeeValues.includes(scanned))) {
      return employee;
    }
  }

  // Pass 2: numeric / leading-zero tolerant match (only if unambiguous)
  const scannedNumerics = scannedValues
    .map(numericQrCore)
    .filter((v): v is string => v !== null);

  if (scannedNumerics.length > 0) {
    const matches: T[] = [];
    for (const employee of employees) {
      const empNumerics = getEmployeeQrValues(employee)
        .map(canonicalQrValue)
        .map(numericQrCore)
        .filter((v): v is string => v !== null);

      if (scannedNumerics.some((scanned) => empNumerics.includes(scanned))) {
        matches.push(employee);
      }
    }
    if (matches.length === 1) {
      return matches[0];
    }
  }

  return null;
}
