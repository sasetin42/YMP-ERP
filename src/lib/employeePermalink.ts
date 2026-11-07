/**
 * Utility functions for generating employee permalinks / slugs.
 */

/**
 * Normalizes an employee name into a URL-friendly slug.
 * Handles "LastName, FirstName MiddleName" as well as "FirstName LastName".
 * e.g., "Alumbres, Glen Lorenzo" -> "glen-lorenzo-alumbres"
 * e.g., "Glen Lorenzo Alumbres" -> "glen-lorenzo-alumbres"
 */
export function getEmployeeSlug(name: string | undefined | null, employeeId?: string | null): string {
  if (!name && !employeeId) return 'employee';
  
  const rawName = (name || '').trim();
  let normalized = rawName;

  if (rawName.includes(',')) {
    const [last, ...rest] = rawName.split(',');
    const firstAndMiddle = rest.join(' ').trim();
    const lastName = last.trim();
    normalized = `${firstAndMiddle} ${lastName}`.trim();
  }

  const slug = normalized
    .toLowerCase()
    .normalize('NFD') // normalize accented characters
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '') // strip special characters
    .trim()
    .replace(/\s+/g, '-') // spaces to hyphen
    .replace(/-+/g, '-'); // collapse multiple hyphens

  return slug || (employeeId ? employeeId.toLowerCase().replace(/[^a-z0-9-]/g, '-') : 'employee');
}

/**
 * Returns the full permalink path for an employee.
 * e.g., /dashboard/employees/glen-lorenzo-alumbres
 */
export function getEmployeePermalink(employee: { name?: string; employeeId?: string } | null | undefined): string {
  if (!employee) return '/dashboard/employees';
  const slug = getEmployeeSlug(employee.name, employee.employeeId);
  return `/dashboard/employees/${slug}`;
}

/**
 * Matches an employee against a slug or employeeId from URL params.
 */
export function matchEmployeeBySlugOrId<T extends { name?: string; employeeId?: string; id?: string }>(
  employees: T[] | undefined | null,
  param: string | undefined | null
): T | null {
  if (!employees || !param) return null;

  const cleanParam = decodeURIComponent(param).trim().toLowerCase();

  // 1. Direct match by employeeId or Firestore id
  const directId = employees.find(
    e => (e.employeeId && e.employeeId.toLowerCase() === cleanParam) || (e.id && e.id.toLowerCase() === cleanParam)
  );
  if (directId) return directId;

  // 2. Exact match on slug generated from employee name / id
  const exactSlug = employees.find(e => getEmployeeSlug(e.name, e.employeeId) === cleanParam);
  if (exactSlug) return exactSlug;

  // 3. Match without hyphens or case-insensitive match on full name
  const nameMatch = employees.find(e => {
    if (!e.name) return false;
    const cleanName = e.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanParamWithoutHyphens = cleanParam.replace(/[^a-z0-9]/g, '');
    return cleanName === cleanParamWithoutHyphens;
  });
  if (nameMatch) return nameMatch;

  return null;
}
