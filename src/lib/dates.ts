// Date helpers. Dates are plain 'YYYY-MM-DD' strings (no time zones to trip over).

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-01' for year + month (1–12). Handles month overflow (13 → next January). */
export function monthKey(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export const yearOf = (date: string | null | undefined) => (date ? Number(date.slice(0, 4)) : null);
export const monthOf = (date: string | null | undefined) => (date ? Number(date.slice(5, 7)) : null);
export const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

/** Today in the phone's own time zone, 'YYYY-MM-DD'. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const thisYear = () => new Date().getFullYear();
export const thisMonth = () => new Date().getMonth() + 1;

/** Whole months from a to b (both 'YYYY-MM-..'): Jan→Mar = 2. */
export const monthsBetween = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

export const addMonths = (key: string, n: number) => monthKey(Number(key.slice(0, 4)), Number(key.slice(5, 7)) + n);

/** "Jan 3, 2027" */
export function niceDate(date: string | null | undefined): string {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "Jan 2027" */
export const niceMonth = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

/** Spreadsheet day number (days since 1899-12-30) → 'YYYY-MM-DD'. */
export function serialToDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** 'Jan' / 'January' → 1. Returns null for anything else. */
export function monthFromName(s: string | null | undefined): number | null {
  if (!s) return null;
  const i = MONTHS.findIndex((m) => s.trim().toLowerCase().startsWith(m.toLowerCase()));
  return i >= 0 ? i + 1 : null;
}
