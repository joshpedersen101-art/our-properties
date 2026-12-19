// The spreadsheet's formulas, as plain functions. Everything is whole cents.
// Each function cites the sheet tab it replaces, so the numbers can be compared one to one.

import type {
  Bill, BillMonth, Category, Deal, DealData, Expense, HomeValue, Investment, ListItem, Person, Property,
  PropertyData, PropertyYear, RentMonth, Room, ScenarioData,
} from '../types';
import { addMonths, MONTHS, monthKey, monthOf, monthsBetween, today, yearOf } from './dates';
import { interestOverMonths, mul, payment, pctOf, rnd, sum } from './money';

export const MONTH_NUMS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

// ───────────────────────── People & shares ─────────────────────────

export const owners = (d: Pick<PropertyData, 'people'>) => [...d.people].sort((a, b) => a.sort - b.sort);

/** Split an amount by ownership %. The last owner takes the rounding remainder, so parts always add up. */
export function splitByOwnership(cents: number, people: Person[]): Record<string, number> {
  const out: Record<string, number> = {};
  let used = 0;
  people.forEach((p, i) => {
    const part = i === people.length - 1 ? cents - used : rnd((cents * Number(p.ownership_pct)) / 100);
    out[p.id] = part;
    used += part;
  });
  return out;
}

export function yearRow(d: PropertyData, year: number): PropertyYear {
  return (
    d.years.find((y) => y.year === year) ?? {
      id: '', property_id: d.property.id, year, goal_per_person_cents: 30000, mileage_rate_cents: 70, carry: {},
      form_interest_cents: null, form_property_tax_cents: null, form_insurance_cents: null, form_pmi_cents: null, notes: '',
    }
  );
}

// ───────────────────────── Rent & Bills ─────────────────────────

/** Expected rent for a room in a month: the latest rent change on or before that month ("later months follow"). */
export function expectedRent(d: PropertyData, roomId: string, key: string): { cents: number; tenant: string } {
  let best: { start: string; cents: number; tenant: string } | null = null;
  for (const c of d.rentChanges) {
    if (c.room_id !== roomId || c.start_month > key) continue;
    if (!best || c.start_month >= best.start) best = { start: c.start_month, cents: c.amount_cents, tenant: c.tenant };
  }
  return best ? { cents: best.cents, tenant: best.tenant } : { cents: 0, tenant: '' };
}

export function expectedBill(d: PropertyData, bill: Bill, bm: BillMonth | undefined): number {
  if (bm?.expected_cents != null) return bm.expected_cents;
  if (bill.kind === 'mortgage' && d.property.full_payment_cents != null && !bill.default_cents) return d.property.full_payment_cents;
  return bill.default_cents;
}

export interface RoomMonth {
  room: Room;
  expected: number;
  tenant: string;
  rm?: RentMonth;
  received: number | null;
  used: number;
  status: 'expected' | 'paid' | 'partly' | 'skipped' | 'extra';
  late: boolean;
}

export interface BillLine {
  bill: Bill;
  bm?: BillMonth;
  expected: number;
  paid: number | null;
  used: number;
}

export interface MonthView {
  m: number;
  key: string;
  rooms: RoomMonth[];
  rentExpected: number;
  rentReceived: number;
  rentUsed: number;
  receivedCount: number;
  bills: BillLine[];
  billsExpected: number;
  billsPaid: number;
  billsUsed: number;
  paidCount: number;
  leftover: number;
  parts: Record<string, number>;
  basedOn: 'Expected' | 'Partly actual' | 'Actual';
  roomsRented: number;
  share: number;
  mortgageEntered: boolean;
  utilitiesPaid: number;
  utilitiesUsed: number;
}

/** Rent & Bills tab, one month column. */
export function monthView(d: PropertyData, year: number, m: number): MonthView {
  const key = monthKey(year, m);
  const rooms = [...d.rooms].filter((r) => r.active).sort((a, b) => a.sort - b.sort);
  const rentRows: RoomMonth[] = rooms.map((room) => {
    const { cents: expected, tenant } = expectedRent(d, room.id, key);
    const rm = d.rentMonths.find((x) => x.room_id === room.id && x.month === key);
    const received = rm?.received_cents ?? null;
    let status: RoomMonth['status'] = 'expected';
    if (received != null) status = received === 0 && expected > 0 ? 'skipped' : received >= expected ? (received > expected ? 'extra' : 'paid') : 'partly';
    return { room, expected, tenant, rm, received, used: received ?? expected, status, late: !!rm?.late };
  });
  const bills = [...d.bills].filter((b) => b.active).sort((a, b) => a.sort - b.sort);
  const billRows: BillLine[] = bills.map((bill) => {
    const bm = d.billMonths.find((x) => x.bill_id === bill.id && x.month === key);
    const expected = expectedBill(d, bill, bm);
    const paid = bm?.paid_cents ?? null;
    return { bill, bm, expected, paid, used: paid ?? expected };
  });
  const rentUsed = sum(rentRows.map((r) => r.used));
  const billsUsed = sum(billRows.map((b) => b.used));
  const leftover = rentUsed - billsUsed;
  const receivedCount = rentRows.filter((r) => r.received != null).length;
  const paidCount = billRows.filter((b) => b.paid != null).length;
  const roomsRented = rentRows.filter((r) => r.expected > 0).length;
  const basedOn: MonthView['basedOn'] =
    receivedCount + paidCount === 0 ? 'Expected' : paidCount === billRows.length && receivedCount >= roomsRented ? 'Actual' : 'Partly actual';
  const mortgage = billRows.find((b) => b.bill.kind === 'mortgage');
  const utilities = billRows.filter((b) => b.bill.kind !== 'mortgage');
  return {
    m, key, rooms: rentRows,
    rentExpected: sum(rentRows.map((r) => r.expected)),
    rentReceived: sum(rentRows.map((r) => r.received)),
    rentUsed, receivedCount,
    bills: billRows,
    billsExpected: sum(billRows.map((b) => b.expected)),
    billsPaid: sum(billRows.map((b) => b.paid)),
    billsUsed, paidCount, leftover,
    parts: splitByOwnership(leftover, owners(d)),
    basedOn, roomsRented,
    share: d.property.bedrooms > 0 ? roomsRented / d.property.bedrooms : 0,
    mortgageEntered: mortgage?.paid != null,
    utilitiesPaid: sum(utilities.map((u) => u.paid)),
    utilitiesUsed: sum(utilities.map((u) => u.used)),
  };
}

// ───────────────────────── Expense Log ─────────────────────────

export interface ExpenseView {
  e: Expense;
  month: number | null;
  complete: boolean;
  missing: string[];
  category?: Category;
  area?: ListItem;
  treatment?: string;
  taxLine?: string;
  share: number | null;
  rentalPart: number;
  towardGoal: number;
}

/** Expense Log's grey columns: month, tax treatment, tax line, rental share, rental part, toward goal, row check. */
export function expenseView(d: PropertyData, e: Expense, months?: MonthView[]): ExpenseView {
  const category = d.categories.find((c) => c.id === e.category_id);
  const area = d.lists.find((l) => l.id === e.area_id);
  const missing: string[] = [];
  if (!e.spent_on) missing.push('date');
  if (!e.description.trim()) missing.push('what it was');
  if (!e.paid_by) missing.push('who paid');
  if (!category) missing.push('category');
  if (e.amount_cents == null) missing.push('amount');
  const complete = missing.length === 0;
  const month = monthOf(e.spent_on);
  let share: number | null = null;
  if (complete && category && month) {
    if (category.tax_treatment === 'Personal') share = 0;
    else if (area?.rule === 'tenant') share = 1;
    else if (area?.rule === 'ours') share = 0;
    else share = (months?.[month - 1] ?? monthView(d, yearOf(e.spent_on)!, month)).share;
  }
  return {
    e, month, complete, missing, category, area,
    treatment: category?.tax_treatment, taxLine: category?.tax_line, share,
    rentalPart: share == null ? 0 : mul(e.amount_cents ?? 0, share),
    towardGoal: complete && category?.counts_toward_goal ? e.amount_cents ?? 0 : 0,
  };
}

// ───────────────────────── A whole year at once ─────────────────────────

export interface BudgetMonth {
  m: number;
  spent: Record<string, number>;
  left: Record<string, number>;
  together: number;
  leftOfGoal: number;
  status: 'Nothing yet' | 'On track' | 'Over';
}

export interface SettleMonth {
  m: number;
  paid: Record<string, number>;
  owedThisMonth: Record<string, number>;
  paybacksIn: Record<string, number>; // net: + means this person paid others back
  balance: Record<string, number>; // + means this person is owed
}

export interface YearView {
  year: number;
  yr: PropertyYear;
  people: Person[];
  months: MonthView[];
  expenses: ExpenseView[];
  toFinish: ExpenseView[];
  budget: BudgetMonth[];
  settle: { carry: Record<string, number>; months: SettleMonth[] };
  avgShare: number;
  mileage: { miles: number; valueCents: number; trips: { id: string; value: number }[] };
  totals: { rentExpected: number; rentReceived: number; rentUsed: number; billsExpected: number; billsPaid: number; billsUsed: number; leftover: number; parts: Record<string, number> };
}

export function buildYear(d: PropertyData, year: number): YearView {
  const yr = yearRow(d, year);
  const people = owners(d);
  const months = MONTH_NUMS.map((m) => monthView(d, year, m));
  const expenses = d.expenses
    .filter((e) => yearOf(e.spent_on) === year || !e.spent_on)
    .map((e) => expenseView(d, e, months))
    .sort((a, b) => (b.e.spent_on ?? '9999').localeCompare(a.e.spent_on ?? '9999') || (b.e.created_at ?? '').localeCompare(a.e.created_at ?? ''));
  const dated = expenses.filter((x) => x.month != null);

  // Monthly Budget tab
  const goal = yr.goal_per_person_cents;
  const budget: BudgetMonth[] = MONTH_NUMS.map((m) => {
    const spent: Record<string, number> = {};
    const left: Record<string, number> = {};
    for (const p of people) {
      spent[p.id] = sum(dated.filter((x) => x.month === m && x.e.paid_by === p.id).map((x) => x.towardGoal));
      left[p.id] = goal - spent[p.id];
    }
    const together = sum(Object.values(spent));
    const leftOfGoal = goal * people.length - together;
    return { m, spent, left, together, leftOfGoal, status: together === 0 ? 'Nothing yet' : leftOfGoal < 0 ? 'Over' : 'On track' };
  });

  // Settle Up tab
  const carry: Record<string, number> = {};
  for (const p of people) carry[p.id] = Number(yr.carry?.[p.id] ?? 0);
  let running = { ...carry };
  const settleMonths: SettleMonth[] = MONTH_NUMS.map((m) => {
    const paid: Record<string, number> = {};
    for (const p of people) paid[p.id] = sum(dated.filter((x) => x.complete && x.month === m && x.e.paid_by === p.id).map((x) => x.e.amount_cents));
    const total = sum(Object.values(paid));
    const fair = splitByOwnership(total, people);
    const owedThisMonth: Record<string, number> = {};
    for (const p of people) owedThisMonth[p.id] = paid[p.id] - fair[p.id];
    const paybacksIn: Record<string, number> = Object.fromEntries(people.map((p) => [p.id, 0]));
    for (const pb of d.paybacks) {
      if (yearOf(pb.paid_on) !== year || monthOf(pb.paid_on) !== m) continue;
      if (pb.from_person in paybacksIn) paybacksIn[pb.from_person] += pb.amount_cents;
      if (pb.to_person in paybacksIn) paybacksIn[pb.to_person] -= pb.amount_cents;
    }
    running = Object.fromEntries(people.map((p) => [p.id, running[p.id] + owedThisMonth[p.id] + paybacksIn[p.id]]));
    return { m, paid, owedThisMonth, paybacksIn, balance: { ...running } };
  });

  // Mileage tab
  const rate = Number(yr.mileage_rate_cents);
  const yearTrips = d.trips.filter((t) => yearOf(t.driven_on) === year);
  const trips = yearTrips.map((t) => ({ id: t.id, value: rnd(Number(t.miles) * rate) }));

  const totals = {
    rentExpected: sum(months.map((x) => x.rentExpected)),
    rentReceived: sum(months.map((x) => x.rentReceived)),
    rentUsed: sum(months.map((x) => x.rentUsed)),
    billsExpected: sum(months.map((x) => x.billsExpected)),
    billsPaid: sum(months.map((x) => x.billsPaid)),
    billsUsed: sum(months.map((x) => x.billsUsed)),
    leftover: sum(months.map((x) => x.leftover)),
    parts: Object.fromEntries(people.map((p) => [p.id, sum(months.map((x) => x.parts[p.id]))])),
  };

  return {
    year, yr, people, months, expenses,
    toFinish: expenses.filter((x) => !x.complete),
    budget,
    settle: { carry, months: settleMonths },
    avgShare: sum(months.map((x) => x.share)) / 12,
    mileage: { miles: sum(yearTrips.map((t) => Number(t.miles))), valueCents: sum(trips.map((t) => t.value)), trips },
    totals,
  };
}

/** "Kendall owes Josh $X" style wording for a two-owner balance. */
export function whoOwes(balance: Record<string, number>, people: Person[]): { text: string; cents: number; debtor?: Person; creditor?: Person } {
  const owed = people.filter((p) => (balance[p.id] ?? 0) > 0).sort((a, b) => balance[b.id] - balance[a.id]);
  const owing = people.filter((p) => (balance[p.id] ?? 0) < 0).sort((a, b) => balance[a.id] - balance[b.id]);
  if (!owed.length || !owing.length || Math.abs(balance[owed[0].id]) < 1) return { text: 'Even', cents: 0 };
  const cents = Math.min(balance[owed[0].id], -balance[owing[0].id]);
  return { text: `${owing[0].name} owes ${owed[0].name}`, cents, debtor: owing[0], creditor: owed[0] };
}

/** The balance at the end of a year, to carry into the next one. */
export const endingBalance = (y: YearView) => y.settle.months[11].balance;

// ───────────────────────── Loan & home value (Home Stats tab) ─────────────────────────

export interface LoanMonth {
  key: string;
  interest: number;
  principal: number;
  extra: number;
  balance: number;
  principalToDate: number;
  interestToDate: number;
}

/**
 * The loan's payment schedule from the first payment. Typing the lender's balance for a month resets the
 * running balance there; extra principal comes off that month.
 */
export function loanSchedule(p: Property, homeValues: HomeValue[], untilKey: string): LoanMonth[] {
  const start = p.loan_start_balance_cents;
  const pi = p.loan_payment_cents;
  const rate = Number(p.loan_rate_pct ?? 0);
  if (!start || !pi || !p.loan_first_payment) return [];
  const byMonth = new Map(homeValues.map((h) => [h.month, h]));
  const out: LoanMonth[] = [];
  let bal = start;
  let paid = 0;
  for (let key = p.loan_first_payment.slice(0, 7) + '-01'; key <= untilKey && bal > 0; key = addMonths(key, 1)) {
    const interest = rnd((bal * rate) / 100 / 12);
    const principal = Math.min(bal, pi - interest);
    const h = byMonth.get(key);
    const extra = Math.min(bal - principal, h?.extra_principal_cents ?? 0);
    bal = bal - principal - extra;
    paid += interest + principal + extra;
    if (h?.lender_balance_cents != null) bal = h.lender_balance_cents;
    const principalToDate = start - bal;
    out.push({ key, interest, principal, extra, balance: bal, principalToDate, interestToDate: paid - principalToDate });
  }
  return out;
}

export function balanceAt(p: Property, schedule: LoanMonth[], key: string): number {
  let bal = p.loan_start_balance_cents ?? 0;
  for (const s of schedule) if (s.key <= key) bal = s.balance;
  return bal;
}

/** Home value for a month: the latest Redfin estimate minus the conservative cut; the purchase price before any. */
export function homeValueAt(p: Property, homeValues: HomeValue[], key: string): { cents: number; source: string; redfin: number | null } {
  const latest = homeValues
    .filter((h) => h.redfin_cents != null && h.month <= key)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  if (!latest) return { cents: p.purchase_price_cents ?? 0, source: 'Purchase price', redfin: null };
  const cut = pctOf(latest.redfin_cents!, Number(p.value_haircut_pct));
  return { cents: latest.redfin_cents! - cut, source: `Redfin less ${Number(p.value_haircut_pct)}%`, redfin: latest.redfin_cents };
}

export interface EquityPoint {
  key: string;
  value: number;
  owed: number;
  equity: number;
}

export function equitySeries(d: PropertyData, untilKey: string): EquityPoint[] {
  const p = d.property;
  const startKey = (p.purchase_date ?? p.loan_first_payment ?? untilKey).slice(0, 7) + '-01';
  const schedule = loanSchedule(p, d.homeValues, untilKey);
  const out: EquityPoint[] = [];
  for (let k = startKey; k <= untilKey; k = addMonths(k, 1)) {
    const value = homeValueAt(p, d.homeValues, k).cents;
    const owed = balanceAt(p, schedule, k);
    out.push({ key: k, value, owed, equity: value - owed });
  }
  return out;
}

/** Months to pay off a balance with a monthly payment (NPER), rounded up. Infinity if it never pays off. */
export function monthsToPayoff(balanceCents: number, ratePct: number, paymentCents: number): number {
  const r = ratePct / 100 / 12;
  if (balanceCents <= 0) return 0;
  if (r === 0) return Math.ceil(balanceCents / paymentCents);
  if (paymentCents <= balanceCents * r) return Infinity;
  const n = -Math.log(1 - (r * balanceCents) / paymentCents) / Math.log(1 + r);
  return Math.ceil(n - 0.01);
}

// ───────────────────────── Tax Summary tab ─────────────────────────

export interface TaxLine {
  key: string;
  line: string;
  label: string;
  logged: number;
  estimate: number;
  perOwner: Record<string, number>;
  how: string;
}

/** Tax lines a category can point at, with their Schedule E line numbers. */
export const TAX_LINES: { key: string; line: string; label: string }[] = [
  { key: 'Advertising', line: '5', label: 'Advertising and tenant screening' },
  { key: 'Auto and travel', line: '6', label: 'Auto and travel' },
  { key: 'Cleaning & maintenance', line: '7', label: 'Cleaning and maintenance' },
  { key: 'Insurance', line: '9', label: 'Home insurance' },
  { key: 'Mortgage insurance', line: '9', label: 'Mortgage insurance' },
  { key: 'Legal & professional', line: '10', label: 'Legal and professional' },
  { key: 'Mortgage interest', line: '12', label: 'Mortgage interest' },
  { key: 'Repairs', line: '14', label: 'Repairs' },
  { key: 'Supplies', line: '15', label: 'Supplies' },
  { key: 'Taxes', line: '16', label: 'Property tax' },
  { key: 'Utilities', line: '17', label: 'Utilities and Wi-Fi' },
  { key: 'Other', line: '19', label: 'Other' },
];
export const DEPRECIATION_LINE = 'Depreciation';
export const NOT_DEDUCTIBLE = 'Not deductible';

export interface TaxSummary {
  rent: TaxLine;
  costs: TaxLine[];
  totalCosts: { logged: number; estimate: number; perOwner: Record<string, number> };
  rentMinusCosts: { logged: number; estimate: number; perOwner: Record<string, number> };
  depHouse: TaxLine;
  depImprovements: TaxLine;
  profit: { estimate: number; perOwner: Record<string, number> };
  bigger: { label: string; cents: number }[];
  missing: string[];
  interestByMonth: number[];
}

export function taxSummary(d: PropertyData, y: YearView): TaxSummary {
  const p = d.property;
  const people = y.people;
  const yr = y.yr;
  const perOwner = (cents: number) => Object.fromEntries(people.map((o) => [o.id, pctOf(cents, Number(o.ownership_pct))]));
  const schedule = loanSchedule(p, d.homeValues, monthKey(y.year, 12));
  const interestByMonth = y.months.map((mv) => schedule.find((s) => s.key === mv.key)?.interest ?? 0);
  const shares = y.months.map((mv) => mv.share);
  const entered = y.months.map((mv) => (mv.mortgageEntered ? 1 : 0));
  const sumShare = (vals: number[], mask?: number[]) => rnd(vals.reduce((a, v, i) => a + v * shares[i] * (mask ? mask[i] : 1), 0));
  const fromExpenses = (taxLine: string) =>
    sum(y.expenses.filter((x) => x.complete && x.treatment === 'Deduct' && x.taxLine === taxLine).map((x) => x.rentalPart));

  const rentLine: TaxLine = {
    key: 'rent', line: '3', label: 'Rent received', logged: y.totals.rentReceived, estimate: y.totals.rentUsed,
    perOwner: perOwner(y.totals.rentUsed), how: 'Rent & Bills. The estimate uses expected rent for months you have not filled in.',
  };

  const escrowLine = (key: string, monthly: number, form: number | null, how: string) => {
    const vals = MONTH_NUMS.map(() => monthly);
    const logged = sumShare(vals, entered) + fromExpenses(key);
    const estimate = (form != null ? mul(form, y.avgShare) : sumShare(vals)) + fromExpenses(key);
    return { logged, estimate, how };
  };

  const costs: TaxLine[] = TAX_LINES.map(({ key, line, label }) => {
    let logged = 0;
    let estimate = 0;
    let how = 'Expense Log, rental part only.';
    if (key === 'Auto and travel') {
      logged = estimate = y.mileage.valueCents + fromExpenses(key);
      how = `Mileage tab: ${y.mileage.miles.toLocaleString()} miles at ${Number(yr.mileage_rate_cents)}¢ a mile (Setup).`;
    } else if (key === 'Insurance') {
      ({ logged, estimate, how } = escrowLine(key, p.escrow_insurance_cents, yr.form_insurance_cents,
        'Setup amount each month times the rental share, or the year-end escrow figure once you type it.'));
    } else if (key === 'Mortgage insurance') {
      ({ logged, estimate, how } = escrowLine(key, p.escrow_pmi_cents, yr.form_pmi_cents,
        'Same method as home insurance. Ask your preparer which line they use.'));
    } else if (key === 'Taxes') {
      ({ logged, estimate, how } = escrowLine(key, p.escrow_tax_cents, yr.form_property_tax_cents,
        'Setup amount each month times the rental share, or the year-end figure once you type it.'));
    } else if (key === 'Mortgage interest') {
      logged = sumShare(interestByMonth, entered) + fromExpenses(key);
      estimate = (yr.form_interest_cents != null ? mul(yr.form_interest_cents, y.avgShare) : sumShare(interestByMonth)) + fromExpenses(key);
      how = 'From the loan payment schedule (Home Stats), or Form 1098 once you type it. Principal is not deductible.';
    } else if (key === 'Utilities') {
      logged = rnd(y.months.reduce((a, mv) => a + mv.utilitiesPaid * mv.share, 0)) + fromExpenses(key);
      estimate = rnd(y.months.reduce((a, mv) => a + mv.utilitiesUsed * mv.share, 0)) + fromExpenses(key);
      how = 'Rent & Bills (everything except the mortgage), times each month’s rental share.';
    } else {
      logged = estimate = fromExpenses(key);
      const cats = d.categories.filter((c) => c.tax_line === key && c.tax_treatment === 'Deduct').map((c) => c.name);
      how = cats.length ? `Expense Log: ${cats.join(', ')}. Rental part only.` : 'No category points here yet (Setup).';
    }
    return { key, line, label, logged, estimate, perOwner: perOwner(estimate), how };
  });

  const totalLogged = sum(costs.map((c) => c.logged));
  const totalEst = sum(costs.map((c) => c.estimate));
  const totalOwners = Object.fromEntries(people.map((o) => [o.id, sum(costs.map((c) => c.perOwner[o.id]))]));
  const years = Number(p.depreciation_years) || 27.5;
  const land = p.land_value_cents;
  const depHouseCents = land == null || !p.purchase_price_cents ? 0 : rnd(((p.purchase_price_cents - land) / years) * y.avgShare);
  const improvements = sum(
    d.investments.filter((i) => i.kind === 'Improvement' && (!i.done_on || yearOf(i.done_on)! < y.year)).map((i) => i.cost_cents),
  );
  const depImpCents = rnd((improvements / years) * y.avgShare);
  const depHouse: TaxLine = {
    key: 'dep-house', line: '18', label: 'Depreciation: the house', logged: depHouseCents, estimate: depHouseCents,
    perOwner: perOwner(depHouseCents),
    how: `Purchase price minus land value, over ${years} years, times the average rental share. Closing costs are left out.`,
  };
  const depImprovements: TaxLine = {
    key: 'dep-imp', line: '18', label: 'Depreciation: earlier improvements', logged: depImpCents, estimate: depImpCents,
    perOwner: perOwner(depImpCents),
    how: `Improvements on Home Investment from before ${y.year}, over ${years} years, times the rental share. A rough figure: furniture and appliances follow a faster schedule and are left out.`,
  };
  const rentMinusCosts = {
    logged: rentLine.logged - totalLogged,
    estimate: rentLine.estimate - totalEst,
    perOwner: Object.fromEntries(people.map((o) => [o.id, rentLine.perOwner[o.id] - totalOwners[o.id]])),
  };
  const profitEst = rentMinusCosts.estimate - depHouseCents - depImpCents;
  const profitOwners = Object.fromEntries(
    people.map((o) => [o.id, rentMinusCosts.perOwner[o.id] - depHouse.perOwner[o.id] - depImprovements.perOwner[o.id]]),
  );

  // Bigger purchases this year (written off over several years, so not in the costs above).
  const bigger: { label: string; cents: number }[] = d.categories
    .filter((c) => c.tax_treatment === 'Depreciate')
    .map((c) => ({ label: c.name, cents: sum(y.expenses.filter((x) => x.complete && x.category?.id === c.id).map((x) => x.rentalPart)) }));
  const yearImprovements = d.investments.filter((i) => i.kind === 'Improvement' && yearOf(i.done_on) === y.year);
  if (yearImprovements.length) bigger.push({ label: `Improvements on Home Investment dated ${y.year} (whole cost)`, cents: sum(yearImprovements.map((i) => i.cost_cents)) });

  const missing: string[] = [];
  if (land == null) missing.push('Add the land value in Setup, or the house depreciation stays at zero. It is on your county property tax notice.');
  if (!p.purchase_price_cents) missing.push('Add the purchase price in Setup.');
  if (!p.loan_start_balance_cents || !p.loan_payment_cents || !p.loan_first_payment) missing.push('Add the loan details in Setup so mortgage interest can be figured.');
  if (y.toFinish.length) missing.push(`${y.toFinish.length} expense ${y.toFinish.length === 1 ? 'entry still needs' : 'entries still need'} info (Expense log → Needs info).`);
  if (!d.years.some((r) => r.year === y.year)) missing.push(`Start ${y.year} in Setup so its goal and mileage rate are saved.`);
  const prev = d.years.find((r) => r.year === y.year - 1);
  if (prev && Number(prev.mileage_rate_cents) === Number(yr.mileage_rate_cents) && y.mileage.miles > 0)
    missing.push(`Check the ${y.year} IRS mileage rate in Setup. It is still the same as ${y.year - 1}.`);
  if (today() > `${y.year}-12-31` && yr.form_interest_cents == null)
    missing.push('Type the Form 1098 mortgage interest and the escrow totals (property tax, insurance, mortgage insurance) below once they arrive in January.');
  return { rent: rentLine, costs, totalCosts: { logged: totalLogged, estimate: totalEst, perOwner: totalOwners }, rentMinusCosts, depHouse, depImprovements, profit: { estimate: profitEst, perOwner: profitOwners }, bigger, missing, interestByMonth };
}

// ───────────────────────── Home Investment tab ─────────────────────────

export const INVESTMENT_KINDS = ['Improvement', 'Repair', 'Furniture & appliances', 'Down payment & closing'] as const;

export function investmentTotals(d: PropertyData) {
  const byKind = Object.fromEntries(INVESTMENT_KINDS.map((k) => [k, sum(d.investments.filter((i) => i.kind === k).map((i) => i.cost_cents))]));
  const places = [...new Set(d.investments.map((i) => i.place || 'Other'))];
  const byPlace = Object.fromEntries(places.map((pl) => [pl, sum(d.investments.filter((i) => (i.place || 'Other') === pl).map((i) => i.cost_cents))]));
  return { byKind, byPlace, total: sum(d.investments.map((i) => i.cost_cents)) };
}

/** Expense Log entries in Depreciate categories (home improvements, appliances), which also count as money put into the house. */
export function investmentFromExpenses(d: PropertyData, year?: number): { e: Expense; category: Category }[] {
  const cats = new Map(d.categories.filter((c) => c.tax_treatment === 'Depreciate').map((c) => [c.id, c]));
  return d.expenses
    .filter((e) => e.category_id && cats.has(e.category_id) && e.amount_cents != null && e.spent_on && (year == null || yearOf(e.spent_on) === year))
    .map((e) => ({ e, category: cats.get(e.category_id!)! }));
}

export const isImprovementInvestment = (i: Investment) => i.kind === 'Improvement';

// ───────────────────────── Projects tab ─────────────────────────

export function projectSpent(d: PropertyData, projectId: string): number {
  return sum(d.expenses.filter((e) => e.project_id === projectId).map((e) => e.amount_cents));
}

export function openStatuses(d: PropertyData): Set<string> {
  const items = d.lists.filter((l) => l.kind === 'project_status');
  if (!items.length) return new Set(['To do', 'In progress', 'Waiting']);
  return new Set(items.filter((l) => l.is_open).map((l) => l.label));
}

// ───────────────────────── Cash Flow tab (scenarios) ─────────────────────────

export interface ScenarioResult {
  rent: number;
  roomsRented: number;
  income: number;
  management: number;
  runningCosts: number;
  noiYear: number;
  capRate: number;
  down: number;
  loan: number;
  pi: number;
  firstYearInterest: number;
  firstYearPrincipal: number;
  monthly: number;
  perOwner: Record<string, number>;
  yearly: number;
  cashIn: number;
  cashReturn: number;
}

export function scenarioResult(s: ScenarioData, people: Person[]): ScenarioResult {
  const rent = sum(s.rents.map((r) => r.cents));
  const roomsRented = s.rents.filter((r) => r.cents > 0).length;
  const income = rent - pctOf(rent, s.vacancy_pct);
  const management = pctOf(income, s.management_pct || 0);
  const runningCosts = sum(s.costs.map((c) => c.cents)) + management;
  const noiYear = (income - runningCosts) * 12;
  const down = pctOf(s.price_cents, s.down_pct);
  const loan = s.price_cents - down;
  const pi = payment(loan, s.rate_pct, s.years);
  const firstYearInterest = interestOverMonths(loan, s.rate_pct, s.years, 12);
  const monthly = income - runningCosts - pi - (s.mortgage_insurance_cents || 0);
  const cashIn = down + s.closing_cents;
  return {
    rent, roomsRented, income, management, runningCosts, noiYear,
    capRate: s.price_cents ? noiYear / s.price_cents : 0,
    down, loan, pi, firstYearInterest, firstYearPrincipal: pi * 12 - firstYearInterest,
    monthly, perOwner: splitByOwnership(monthly, people), yearly: monthly * 12, cashIn,
    cashReturn: cashIn ? (monthly * 12) / cashIn : 0,
  };
}

/** A scenario filled from today's real numbers: this year's rents, Setup's escrow amounts, average expected bills. */
export function liveScenario(d: PropertyData, y: YearView): ScenarioData {
  const p = d.property;
  const now = monthKey(y.year, 1);
  const utilityBills = d.bills.filter((b) => b.kind !== 'mortgage' && b.active);
  const utilities = rnd(sum(y.months.map((mv) => sum(mv.bills.filter((b) => utilityBills.includes(b.bill)).map((b) => b.expected)))) / 12);
  return {
    rents: d.rooms.filter((r) => r.active).sort((a, b) => a.sort - b.sort).map((r) => ({ label: r.name, cents: expectedRent(d, r.id, now).cents })),
    vacancy_pct: 5,
    management_pct: 0,
    costs: [
      { label: 'Repairs and maintenance', cents: 10000 },
      { label: 'Property tax', cents: p.escrow_tax_cents },
      { label: 'Home insurance', cents: p.escrow_insurance_cents },
      { label: 'Utilities and Wi-Fi', cents: utilities },
      { label: 'HOA, reserves, pest, accounting', cents: 0 },
    ],
    price_cents: p.purchase_price_cents ?? 0,
    down_pct: p.purchase_price_cents && p.loan_start_balance_cents ? rnd(((p.purchase_price_cents - p.loan_start_balance_cents) / p.purchase_price_cents) * 100000) / 1000 : 20,
    closing_cents: 0,
    rate_pct: Number(p.loan_rate_pct ?? 6),
    years: p.loan_term_years ?? 30,
    mortgage_insurance_cents: p.escrow_pmi_cents,
  };
}

// ───────────────────────── Move-Out Plan tab ─────────────────────────

export interface MoveOutChoice {
  roomId: string;
  startMonth: number | null; // first month a new tenant pays; null = nobody moves out of this room
  rentCents: number;
}

export function moveOutPlan(y: YearView, choices: MoveOutChoice[]) {
  const rows = y.months.map((mv) => {
    const added: Record<string, number> = {};
    for (const c of choices) {
      const roomMonth = mv.rooms.find((r) => r.room.id === c.roomId);
      // A room that already has rent that month is already rented, so nothing is added.
      added[c.roomId] = c.startMonth && mv.m >= c.startMonth && !(roomMonth && roomMonth.expected > 0) ? c.rentCents : 0;
    }
    const extra = sum(Object.values(added));
    const rentAfter = mv.rentUsed + extra;
    const stay = mv.leftover;
    const move = rentAfter - mv.billsUsed;
    return {
      m: mv.m, rentStay: mv.rentUsed, added, rentAfter, bills: mv.billsUsed, stay, move,
      stayParts: splitByOwnership(stay, y.people), moveParts: splitByOwnership(move, y.people),
    };
  });
  return {
    rows,
    extraThisYear: sum(rows.map((r) => r.rentAfter - r.rentStay)),
    addedByRoom: Object.fromEntries(choices.map((c) => [c.roomId, sum(rows.map((r) => r.added[c.roomId]))])),
    totals: {
      rentStay: sum(rows.map((r) => r.rentStay)), rentAfter: sum(rows.map((r) => r.rentAfter)), bills: sum(rows.map((r) => r.bills)),
      stay: sum(rows.map((r) => r.stay)), move: sum(rows.map((r) => r.move)),
      stayParts: splitByOwnership(sum(rows.map((r) => r.stay)), y.people), moveParts: splitByOwnership(sum(rows.map((r) => r.move)), y.people),
    },
  };
}

// ───────────────────────── Deal analyzer ─────────────────────────

export interface DealResult {
  grossRent: number; // rooms that pay rent
  fullRent: number; // every room, as if fully rented
  vacancy: number;
  effectiveRent: number;
  operating: number;
  noiMonthly: number;
  noiYear: number;
  down: number;
  loan: number;
  pi: number;
  monthly: number;
  yearly: number;
  cashToClose: number;
  cashOnCash: number;
  capRate: number;
  capRateFull: number;
  dscr: number;
  onePercent: number;
  passesOnePercent: boolean;
  breakEvenRent: number;
}

export function dealResult(d: DealData): DealResult {
  const paying = d.rooms.filter((r) => !(d.house_hack && r.we_live_here));
  const grossRent = sum(paying.map((r) => r.rent_cents));
  const fullRent = sum(d.rooms.map((r) => r.rent_cents));
  const varPct = d.vacancy_pct + d.maintenance_pct + d.capex_pct + d.management_pct;
  const fixed = d.property_tax_cents + d.insurance_cents + d.hoa_cents + d.utilities_cents;
  const opFor = (rent: number) => fixed + pctOf(rent, d.maintenance_pct) + pctOf(rent, d.capex_pct) + pctOf(rent, d.management_pct);
  const vacancy = pctOf(grossRent, d.vacancy_pct);
  const effectiveRent = grossRent - vacancy;
  const operating = opFor(grossRent);
  const noiMonthly = effectiveRent - operating;
  const noiFull = fullRent - pctOf(fullRent, d.vacancy_pct) - opFor(fullRent);
  const down = pctOf(d.price_cents, d.down_pct);
  const loan = d.price_cents - down;
  const pi = payment(loan, d.rate_pct, d.years);
  const monthly = noiMonthly - pi;
  const cashToClose = down + d.closing_cents + d.rehab_cents;
  const basis = d.price_cents + d.rehab_cents;
  return {
    grossRent, fullRent, vacancy, effectiveRent, operating, noiMonthly, noiYear: noiMonthly * 12,
    down, loan, pi, monthly, yearly: monthly * 12, cashToClose,
    cashOnCash: cashToClose ? (monthly * 12) / cashToClose : 0,
    capRate: d.price_cents ? (noiMonthly * 12) / d.price_cents : 0,
    capRateFull: d.price_cents ? (noiFull * 12) / d.price_cents : 0,
    dscr: pi ? noiMonthly / pi : 0,
    onePercent: basis ? fullRent / basis : 0,
    passesOnePercent: basis ? fullRent / basis >= 0.01 : false,
    breakEvenRent: varPct < 100 ? rnd((fixed + pi) / (1 - varPct / 100)) : 0,
  };
}

export function emptyDeal(): DealData {
  return {
    price_cents: 45000000, down_pct: 10, rate_pct: 6.5, years: 30, closing_cents: 900000, rehab_cents: 0,
    rooms: [
      { label: 'Room 1', rent_cents: 65000, we_live_here: true },
      { label: 'Room 2', rent_cents: 65000, we_live_here: false },
      { label: 'Room 3', rent_cents: 65000, we_live_here: false },
    ],
    vacancy_pct: 5, property_tax_cents: 20000, insurance_cents: 12000, hoa_cents: 0, utilities_cents: 30000,
    maintenance_pct: 5, capex_pct: 5, management_pct: 0, house_hack: true,
  };
}

export const dealData = (deal: Deal): DealData => ({ ...emptyDeal(), ...(deal.data ?? {}) });

export const monthName = (m: number) => MONTHS[m - 1];
export { monthsBetween };
