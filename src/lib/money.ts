// Money helpers. All amounts are whole cents (integers). Never store floats.

/** Round to a whole number, halves away from zero (like a spreadsheet's ROUND). */
export function rnd(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const a = Math.abs(x);
  // A tiny nudge so 2156066.4999999998 (a floating-point artifact of 2156066.5) still rounds up.
  const r = Math.floor(a + 0.5 + 1e-7 * Math.max(1, a / 1e6));
  return x < 0 ? -r : r;
}

/** cents × percent (5 = 5%), rounded to whole cents. */
export const pctOf = (cents: number, pct: number) => rnd((cents * pct) / 100);

/** cents × a fraction (0.6667), rounded to whole cents. */
export const mul = (cents: number, f: number) => rnd(cents * f);

export const sum = (xs: Array<number | null | undefined>) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const fmt0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0, minimumFractionDigits: 0 });

/** $1,234.56 (negative shows as −$1,234.56). */
export function money(cents: number | null | undefined, opts: { whole?: boolean; blank?: string } = {}): string {
  if (cents == null) return opts.blank ?? '—';
  const s = (opts.whole ? fmt0 : fmt).format(Math.abs(cents) / 100);
  return cents < 0 ? `−${s}` : s;
}

/** +$12.00 / −$12.00 */
export const signedMoney = (cents: number) => (cents > 0 ? '+' : '') + money(cents);

/**
 * Turns what someone typed ("1,234.5", "$12", "-3.10", "(45.00)") into cents. Returns null when blank,
 * NaN when it isn't a number.
 */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  if (typeof input === 'number') return rnd(input * 100);
  let s = input.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$,\s]/g, '').replace(/^[−–]/, '-');
  if (s.startsWith('-')) {
    neg = !neg;
    s = s.slice(1);
  }
  if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') return NaN;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2)) + (Number(frac[2] ?? 0) >= 5 ? 1 : 0);
  return neg ? -cents : cents;
}

/** cents → "1234.56" for an input box. */
export const centsToInput = (cents: number | null | undefined) => (cents == null ? '' : (cents / 100).toFixed(2));

export const pct = (f: number, digits = 1) => `${(f * 100).toFixed(digits)}%`;

/** Monthly loan payment (principal + interest) in cents, like the spreadsheet's −PMT(). */
export function payment(principalCents: number, annualRatePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (!principalCents || !n) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return rnd(principalCents / n);
  return rnd((principalCents * r) / (1 - Math.pow(1 + r, -n)));
}

/** Interest paid in the first `months` payments (like CUMIPMT), in cents. */
export function interestOverMonths(principalCents: number, annualRatePct: number, years: number, months = 12): number {
  const n = Math.round(years * 12);
  const r = annualRatePct / 100 / 12;
  if (!principalCents || !n || r === 0) return 0;
  const pmt = (principalCents * r) / (1 - Math.pow(1 + r, -n));
  let bal = principalCents;
  let interest = 0;
  for (let i = 0; i < Math.min(months, n); i++) {
    const int = bal * r;
    interest += int;
    bal -= pmt - int;
  }
  return rnd(interest);
}
