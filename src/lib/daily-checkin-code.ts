/**
 * Daily check-in pass contract for the QR attendance terminal.
 *
 * A daily pass is a site-level poster: one code per date and site, plus a
 * rotating nonce. The terminal resolves a pass to an employee before handing it
 * to the shared attendance pipeline, so shifts, sessions, offline queueing and
 * the live feed behave exactly like a badge scan.
 */

export const DAILY_PASS_PREFIX = 'YMP-CHK';

const STORAGE_KEY = 'yamashita_daily_checkin_passes';
const MAX_STORED_PASSES = 30;

export type DailyPassMode = 'auto' | 'in' | 'out';

export interface DailyCheckInPass {
  app: 'YMP-ERP';
  type: 'DAILY_CHECKIN_CODE';
  v: 1;
  daily_code: string;
  /** Local calendar date the pass is valid for (yyyy-MM-dd). */
  date: string;
  site_id: string;
  site_name: string;
  mode: DailyPassMode;
  token: string;
  generated_at: string;
  expires_at: string;
}

export interface DailyPassSite {
  id: string;
  name: string;
}

export const DAILY_PASS_SITES: DailyPassSite[] = [
  { id: 'all_sites', name: 'All sites — universal pass' },
  { id: 'head_office', name: 'Head office' },
  { id: 'plant', name: 'Plant / production' },
  { id: 'warehouse', name: 'Warehouse' },
  { id: 'project_site', name: 'Project site' },
];

export function dailyPassSiteName(siteId: string): string {
  return DAILY_PASS_SITES.find((site) => site.id === siteId)?.name || 'Attendance terminal';
}

/** `YMP-CHK-20261112-ALL-AB12` — printed on the poster and copyable. */
export function buildDailyPassCode(date: string, siteId: string, nonce: string): string {
  const cleanDate = date.replace(/-/g, '');
  const sitePrefix = siteId === 'all_sites'
    ? 'ALL'
    : siteId.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 4) || 'SITE';
  return `${DAILY_PASS_PREFIX}-${cleanDate}-${sitePrefix}-${nonce.toUpperCase()}`;
}

export function buildDailyPass(params: {
  date: string;
  siteId: string;
  mode: DailyPassMode;
  nonce: string;
}): DailyCheckInPass {
  const code = buildDailyPassCode(params.date, params.siteId, params.nonce);
  return {
    app: 'YMP-ERP',
    type: 'DAILY_CHECKIN_CODE',
    v: 1,
    daily_code: code,
    date: params.date,
    site_id: params.siteId,
    site_name: dailyPassSiteName(params.siteId),
    mode: params.mode,
    token: btoa(`${code}:${params.date}:${params.siteId}:${params.mode}`),
    generated_at: new Date().toISOString(),
    expires_at: `${params.date}T23:59:59.999Z`,
  };
}

/** Keeps recent passes so a printed code can still be recognised after reload. */
export function storeDailyPass(pass: DailyCheckInPass): void {
  try {
    const stored = getStoredDailyPasses().filter((item) => item.daily_code !== pass.daily_code);
    stored.unshift(pass);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored.slice(0, MAX_STORED_PASSES)));
  } catch {
    // Storage unavailable (private mode) — the pass still works in this session.
  }
}

export function getStoredDailyPasses(): DailyCheckInPass[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is DailyCheckInPass =>
        !!item && typeof item === 'object' && typeof (item as DailyCheckInPass).daily_code === 'string',
    );
  } catch {
    return [];
  }
}

function normalisePass(value: unknown): DailyCheckInPass | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Partial<DailyCheckInPass>;
  if (record.type !== 'DAILY_CHECKIN_CODE' || typeof record.daily_code !== 'string') return null;
  if (typeof record.date !== 'string') return null;

  const mode: DailyPassMode =
    record.mode === 'in' || record.mode === 'out' ? record.mode : 'auto';

  return {
    app: 'YMP-ERP',
    type: 'DAILY_CHECKIN_CODE',
    v: 1,
    daily_code: record.daily_code,
    date: record.date,
    site_id: typeof record.site_id === 'string' ? record.site_id : 'all_sites',
    site_name: typeof record.site_name === 'string' ? record.site_name : dailyPassSiteName('all_sites'),
    mode,
    token: typeof record.token === 'string' ? record.token : record.daily_code,
    generated_at: typeof record.generated_at === 'string' ? record.generated_at : new Date().toISOString(),
    expires_at: typeof record.expires_at === 'string' ? record.expires_at : `${record.date}T23:59:59.999Z`,
  };
}

/**
 * Recognises a daily pass from the poster payload or from its printed code.
 * Returns null for anything else, including ordinary employee badges.
 */
export function parseDailyCheckInPass(rawValue: string): DailyCheckInPass | null {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      return normalisePass(JSON.parse(trimmed));
    } catch {
      return null;
    }
  }

  if (!trimmed.toUpperCase().startsWith(`${DAILY_PASS_PREFIX}-`)) return null;

  const code = trimmed.toUpperCase();
  const stored = getStoredDailyPasses().find((pass) => pass.daily_code.toUpperCase() === code);
  if (stored) return stored;

  // A printed code from another terminal: rebuild the date from the code.
  const parts = code.split('-');
  const datePart = parts[2] && parts[2].length === 8
    ? `${parts[2].slice(0, 4)}-${parts[2].slice(4, 6)}-${parts[2].slice(6, 8)}`
    : new Date().toISOString().split('T')[0];

  return normalisePass({
    type: 'DAILY_CHECKIN_CODE',
    daily_code: code,
    date: datePart,
    site_id: 'all_sites',
    site_name: dailyPassSiteName('all_sites'),
    mode: 'auto',
    token: code,
  });
}
