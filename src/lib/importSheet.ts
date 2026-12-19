// One-time import of our house Google Sheet (downloaded as .xlsx). Rows are found by their labels.
// Reads each tab, builds the app's rows, and remembers the sheet's own totals so the app can
// show a side-by-side check afterwards. The sheet itself is never changed.

import type {
  Bill, BillMonth, Category, Contact, Expense, HomeValue, Investment, InvestingAccount, InvestmentKind, ListItem, Note,
  Payback, Person, PersonalLine, PersonalSection, Project, Property, PropertyData, PropertyYear, RentChange, RentMonth,
  Room, Scenario, ScenarioData, TaxTreatment, Trip,
} from '../types';
import { MONTHS, monthFromName, monthKey, serialToDate } from './dates';
import { money, rnd } from './money';
import type { Sheet, Workbook } from './xlsx';
import { col } from './xlsx';
import {
  buildYear, equitySeries, investmentTotals, openStatuses, projectSpent, scenarioResult, taxSummary,
} from './calc';

const uuid = () => crypto.randomUUID();
const cents = (v: number | null | undefined) => (v == null ? null : rnd(v * 100));
const pctNum = (f: number | null | undefined) => (f == null ? 0 : Math.round(f * 100 * 1000) / 1000); // 0.055 → 5.5
const dateOf = (s: Sheet, addr: string) => {
  const v = s.get(addr);
  if (typeof v === 'number') return serialToDate(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  if (typeof v === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v.trim())) {
    const [m, d, y] = v.trim().split('/').map(Number);
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return null;
};

/** Row number of the first cell in column A equal to `label` (case-insensitive), searching from `from`. */
function findRow(s: Sheet, label: string, from = 1, to = 1000, column = 'A'): number {
  const want = label.trim().toLowerCase();
  for (let r = from; r <= to; r++) if (s.str(`${column}${r}`).toLowerCase() === want) return r;
  return -1;
}

export interface SheetCheck {
  key: string;
  label: string;
  sheet: number; // cents (or a plain count for counts)
  isCount?: boolean;
}

export interface ImportBundle {
  data: PropertyData;
  year: number;
  personNames: string[];
  checks: SheetCheck[];
  summary: { label: string; count: number }[];
}

export interface PersonalBundle {
  lines: Omit<PersonalLine, 'owner'>[];
  accounts: Omit<InvestingAccount, 'owner'>[];
  years: number[];
  totalIncome: Record<number, number>;
}

const AREA_RULES: Record<string, 'shared' | 'tenant' | 'ours'> = { 'whole house': 'shared', 'tenant area': 'tenant', 'our space': 'ours' };

export function importSheet(wb: Workbook, userId = '00000000-0000-0000-0000-000000000000'): ImportBundle {
  const setup = wb.sheet('Setup');
  const year = setup.num('B5') ?? new Date().getFullYear();
  const pid = uuid();

  // ── Setup: people ──
  const personNames: string[] = [];
  for (let r = 5; r < 30 && setup.str(`K${r}`); r++) personNames.push(setup.str(`K${r}`));
  if (!personNames.length) personNames.push('Owner 1', 'Owner 2');
  const firstShare = setup.num('B7') ?? 1 / personNames.length;
  const people: Person[] = personNames.map((name, i) => ({
    id: uuid(), property_id: pid, name, sort: i, user_id: null,
    ownership_pct: personNames.length === 2 ? Math.round((i === 0 ? firstShare : 1 - firstShare) * 100000) / 1000 : Math.round(100000 / personNames.length) / 1000,
  }));
  const personByName = (n: string) => people.find((p) => p.name.toLowerCase() === n.trim().toLowerCase());

  // ── Setup: house and loan ──
  const stats = wb.sheet('Home Stats');
  const price = cents(setup.num('B14'));
  const loanAmount = cents(setup.num('B16')) ?? (price != null && setup.num('B15') != null ? price - rnd(price * setup.num('B15')!) : null);
  const property: Property = {
    id: pid,
    nickname: (stats.str('B44').split(',')[0] || 'Home').replace(/^(\d+)\s+E\s+/, '$1 '),
    address: stats.str('B44'),
    purchase_date: dateOf(stats, 'B45'),
    purchase_price_cents: price,
    land_value_cents: cents(setup.num('B25')),
    bedrooms: setup.num('B10') ?? stats.num('B47') ?? 1,
    depreciation_years: setup.num('B26') ?? 27.5,
    lender: '',
    loan_start_balance_cents: loanAmount,
    loan_rate_pct: pctNum(setup.num('B17')),
    loan_term_years: setup.num('B18'),
    loan_payment_cents: cents(setup.num('B20')),
    loan_first_payment: dateOf(setup, 'B19'),
    escrow_tax_cents: cents(setup.num('B21')) ?? 0,
    escrow_insurance_cents: cents(setup.num('B22')) ?? 0,
    escrow_pmi_cents: cents(setup.num('B23')) ?? 0,
    full_payment_cents: cents(setup.num('B24')),
    value_haircut_pct: pctNum(stats.num('G4') ?? 0.035),
    redfin_url: stats.links.get('A53') ?? '',
    facts: {
      bathrooms: stats.num('B48'),
      square_feet: stats.num('B49'),
      property_tax_bill: stats.num('B51') != null ? cents(stats.num('B51')) : null,
      sale_date_note: stats.str('C45'),
      setup_notes: [
        ['Purchase price', setup.str('C14')], ['Interest rate', setup.str('C17')], ['First payment', setup.str('C19')],
        ['Property tax', setup.str('C21')], ['Full payment', setup.str('C24')], ['Land value', setup.str('C25')],
      ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n'),
    },
    invite_code: '',
    created_by: userId,
  };

  // ── Setup: categories & lists ──
  const categories: Category[] = [];
  for (let r = 5; r < 40; r++) {
    const name = setup.str(`E${r}`);
    const treatment = setup.str(`F${r}`) as TaxTreatment;
    if (!name || !['Deduct', 'Depreciate', 'Personal'].includes(treatment)) continue;
    categories.push({
      id: uuid(), property_id: pid, name, tax_treatment: treatment, tax_line: setup.str(`G${r}`) || 'Other',
      counts_toward_goal: setup.str(`H${r}`).toLowerCase() !== 'no', description: setup.str(`I${r}`), sort: categories.length,
    });
  }
  const lists: ListItem[] = [];
  const addList = (kind: ListItem['kind'], label: string, extra: Partial<ListItem> = {}) => {
    if (!label || lists.some((l) => l.kind === kind && l.label.toLowerCase() === label.toLowerCase())) return;
    lists.push({ id: uuid(), property_id: pid, kind, label, rule: null, is_open: true, sort: lists.filter((l) => l.kind === kind).length, ...extra });
  };
  for (let r = 5; r < 30 && setup.str(`L${r}`); r++) addList('expense_area', setup.str(`L${r}`), { rule: AREA_RULES[setup.str(`L${r}`).toLowerCase()] ?? 'shared' });
  for (let r = 5; r < 30 && setup.str(`N${r}`); r++) {
    const s = setup.str(`N${r}`);
    addList('project_status', s, { is_open: !['done', 'dropped'].includes(s.toLowerCase()) });
  }

  // ── Years ──
  const yearId = uuid();
  const josh = people[0];
  const carryCents = rnd((setup.num('B9') ?? 0) * (1 - firstShare) * 100);
  const carry: Record<string, number> = {};
  if (people.length === 2) {
    carry[people[0].id] = carryCents;
    carry[people[1].id] = -carryCents;
  }
  const budget = wb.sheet('Monthly Budget');
  const forScale = [budget.str('J5'), budget.str('J6')].filter(Boolean).join(' ');
  const rb = wb.sheet('Rent & Bills');
  const years: PropertyYear[] = [
    {
      id: yearId, property_id: pid, year, goal_per_person_cents: cents(setup.num('B6')) ?? 30000,
      mileage_rate_cents: rnd((setup.num('B11') ?? 0.7) * 1000) / 10, carry,
      form_interest_cents: null, form_property_tax_cents: null, form_insurance_cents: null, form_pmi_cents: null,
      notes: [setup.str('C6'), setup.str('C9') && `Carried balance: ${setup.str('C9')}`, setup.str('C11') && `Mileage rate: ${setup.str('C11')}`]
        .filter(Boolean).join('\n'),
    },
  ];
  void josh;

  // ── Rent & Bills ──
  const rooms: Room[] = [];
  const rentChanges: RentChange[] = [];
  const rentMonths: RentMonth[] = [];
  const bills: Bill[] = [];
  const billMonths: BillMonth[] = [];
  const mcol = (m: number) => col(m); // Jan is column B (index 1)
  const rExp = findRow(rb, 'Rent expected');
  const rRec = findRow(rb, 'Rent received (type it in)');
  for (let r = rExp + 1; r < rRec && rb.str(`A${r}`) && rb.str(`A${r}`).toLowerCase() !== 'total expected'; r++) {
    const label = rb.str(`A${r}`);
    const [roomName, who = ''] = label.split(/:\s*/);
    const owner = personByName(who);
    const room: Room = {
      id: uuid(), property_id: pid, name: roomName.trim(), owner_person_id: owner?.id ?? null, sort: rooms.length, active: true,
      notes: rb.str(`O${r}`) && !/given by/i.test(rb.str(`O${r}`)) ? rb.str(`O${r}`) : '',
    };
    rooms.push(room);
    let last: number | null = null;
    for (let m = 1; m <= 12; m++) {
      const v = cents(rb.num(`${mcol(m)}${r}`)) ?? 0;
      if (m === 1 || v !== last) {
        rentChanges.push({
          id: uuid(), property_id: pid, room_id: room.id, start_month: monthKey(year, m), amount_cents: v,
          tenant: owner ? '' : who.trim(), note: m === 1 && /given by/i.test(rb.str(`O${r}`)) ? rb.str(`O${r}`) : '',
        });
      }
      last = v;
    }
    const recRow = rRec + 1 + (r - rExp - 1);
    for (let m = 1; m <= 12; m++) {
      const v = rb.num(`${mcol(m)}${recRow}`);
      if (v != null) rentMonths.push({ id: uuid(), property_id: pid, room_id: room.id, month: monthKey(year, m), received_cents: cents(v), received_on: null, late: false, note: '' });
    }
  }
  const bExp = findRow(rb, 'Bills expected');
  const bPaid = findRow(rb, 'Bills paid (type it in)');
  const yearNotes: string[] = [];
  for (let r = bExp + 1; r < bPaid && rb.str(`A${r}`) && rb.str(`A${r}`).toLowerCase() !== 'total expected'; r++) {
    const name = rb.str(`A${r}`);
    const isMortgage = /mortgage/i.test(name);
    const dec = cents(rb.num(`M${r}`)) ?? 0;
    const note = rb.str(`O${r}`);
    const bill: Bill = {
      id: uuid(), property_id: pid, name, kind: isMortgage ? 'mortgage' : 'utility',
      default_cents: isMortgage ? 0 : dec, sort: bills.length, active: true,
      note: note && !/^from setup$/i.test(note) ? note : isMortgage ? 'Expected amount is the full monthly payment from Setup.' : '',
    };
    bills.push(bill);
    const paidRow = bPaid + 1 + (r - bExp - 1);
    const paidNote = rb.str(`O${paidRow}`);
    if (paidNote) yearNotes.push(paidNote);
    for (let m = 1; m <= 12; m++) {
      const exp = cents(rb.num(`${mcol(m)}${r}`));
      const paid = cents(rb.num(`${mcol(m)}${paidRow}`));
      const expected = isMortgage ? (exp != null && exp !== property.full_payment_cents ? exp : null) : exp != null && exp !== dec ? exp : null;
      if (expected != null || paid != null)
        billMonths.push({ id: uuid(), property_id: pid, bill_id: bill.id, month: monthKey(year, m), expected_cents: expected, paid_cents: paid, paid_on: null, note: '' });
    }
  }
  // Last year, for reference: actual bills paid by month.
  const refRow = findRow(rb, `${year - 1}, for reference`);
  const lastYearNotes: string[] = [];
  if (refRow > 0) {
    for (let r = refRow + 1; r < refRow + 20 && rb.str(`A${r}`); r++) {
      const label = rb.str(`A${r}`);
      const bill = bills.find((b) => b.name.toLowerCase() === label.toLowerCase());
      const vals = MONTHS.map((_, i) => cents(rb.num(`${mcol(i + 1)}${r}`)));
      if (bill) {
        vals.forEach((v, i) => {
          if (v != null) billMonths.push({ id: uuid(), property_id: pid, bill_id: bill.id, month: monthKey(year - 1, i + 1), expected_cents: v, paid_cents: v, paid_on: null, note: '' });
        });
      } else {
        const parts = vals.map((v, i) => (v != null ? `${MONTHS[i]} ${money(v)}` : null)).filter(Boolean);
        if (parts.length) lastYearNotes.push(`${label} in ${year - 1}: ${parts.join(', ')}`);
      }
      if (rb.str(`O${r}`)) lastYearNotes.push(rb.str(`O${r}`));
    }
  }
  years[0].notes = [years[0].notes, ...yearNotes].filter(Boolean).join('\n');
  years.push({
    id: uuid(), property_id: pid, year: year - 1, goal_per_person_cents: years[0].goal_per_person_cents,
    mileage_rate_cents: years[0].mileage_rate_cents, carry: {}, form_interest_cents: null, form_property_tax_cents: null,
    form_insurance_cents: null, form_pmi_cents: null,
    notes: [forScale && `Spending pace: ${forScale}`, ...lastYearNotes].filter(Boolean).join('\n'),
  });

  // ── Expense Log ──
  const log = wb.sheet('Expense Log');
  const expenses: Expense[] = [];
  for (let r = 5; r <= 2000; r++) {
    const any = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].some((c) => log.get(`${c}${r}`) != null);
    if (!any) {
      if (r > 700) break;
      continue;
    }
    const cat = categories.find((c) => c.name.toLowerCase() === log.str(`D${r}`).toLowerCase());
    const area = lists.find((l) => l.kind === 'expense_area' && l.label.toLowerCase() === log.str(`F${r}`).toLowerCase());
    expenses.push({
      id: uuid(), property_id: pid, spent_on: dateOf(log, `A${r}`), description: log.str(`B${r}`),
      paid_by: personByName(log.str(`C${r}`))?.id ?? null, category_id: cat?.id ?? null, amount_cents: cents(log.num(`E${r}`)),
      area_id: area?.id ?? null, store: log.str(`G${r}`), notes: [log.str(`H${r}`), log.links.get(`H${r}`)].filter(Boolean).join(' '),
      receipt_path: null, project_id: null, created_at: new Date(Date.now() + r).toISOString(),
    });
  }

  // ── Settle Up payback log ──
  const su = wb.sheet('Settle Up');
  const paybacks: Payback[] = [];
  for (let r = 5; r <= 200; r++) {
    const amt = cents(su.num(`L${r}`));
    const from = personByName(su.str(`K${r}`));
    const date = dateOf(su, `J${r}`);
    if (!amt || !from || !date) continue;
    const to = people.find((p) => p.id !== from.id)!;
    paybacks.push({ id: uuid(), property_id: pid, paid_on: date, from_person: from.id, to_person: to.id, amount_cents: amt, note: su.str(`M${r}`) });
  }

  // ── Mileage ──
  const mi = wb.sheet('Mileage');
  const trips: Trip[] = [];
  for (let r = 5; r <= 1000; r++) {
    const date = dateOf(mi, `A${r}`);
    const miles = mi.num(`E${r}`);
    if (!date && miles == null) continue;
    trips.push({
      id: uuid(), property_id: pid, driven_on: date ?? `${year}-01-01`, driver: personByName(mi.str(`B${r}`))?.id ?? null,
      purpose: mi.str(`C${r}`), route: mi.str(`D${r}`), miles: Math.round((miles ?? 0) * 10) / 10,
    });
  }

  // ── Home Investment ──
  const hi = wb.sheet('Home Investment');
  const investments: Investment[] = [];
  for (let r = 5; r <= 200; r++) {
    const item = hi.str(`A${r}`);
    if (!item || /^total/i.test(item)) continue;
    const kind = (['Improvement', 'Repair', 'Furniture & appliances', 'Down payment & closing'].find((k) => k.toLowerCase() === hi.str(`B${r}`).toLowerCase()) ?? 'Improvement') as InvestmentKind;
    investments.push({ id: uuid(), property_id: pid, item, kind, place: hi.str(`C${r}`), cost_cents: cents(hi.num(`D${r}`)) ?? 0, done_on: null, notes: hi.str(`E${r}`), sort: investments.length });
    addList('place', hi.str(`C${r}`));
  }

  // ── Home Stats: values and lender balances ──
  const homeValues: HomeValue[] = [];
  const hsStart = findRow(stats, 'Start', 20, 60);
  const hvRow = (r: number, key: string) => {
    const redfin = cents(stats.num(`G${r}`));
    const lender = cents(stats.num(`E${r}`));
    const extra = cents(stats.num(`D${r}`));
    if (redfin != null || lender != null || extra) homeValues.push({ id: uuid(), property_id: pid, month: key, redfin_cents: redfin, lender_balance_cents: lender, extra_principal_cents: extra || null, note: r === hsStart ? stats.str('A40') : '' });
  };
  if (hsStart > 0) {
    hvRow(hsStart, monthKey(year - 1, 12));
    for (let m = 1; m <= 12; m++) hvRow(hsStart + m, monthKey(year, m));
  }

  // ── Projects ──
  const pj = wb.sheet('Projects');
  const projects: Project[] = [];
  const pHead = findRow(pj, 'Status');
  for (let r = pHead + 1; r <= 1000; r++) {
    const title = pj.str(`B${r}`);
    if (!title) continue;
    const status = pj.str(`A${r}`) || 'To do';
    addList('project_status', status, { is_open: !['done', 'dropped'].includes(status.toLowerCase()) });
    addList('place', pj.str(`C${r}`));
    projects.push({
      id: uuid(), property_id: pid, status, title, place: pj.str(`C${r}`), when_text: pj.str(`D${r}`),
      target_month: monthFromName(pj.str(`E${r}`)), who: pj.str(`F${r}`), estimate_cents: cents(pj.num(`G${r}`)),
      link: pj.links.get(`I${r}`) ?? (/^https?:/i.test(pj.str(`I${r}`)) ? pj.str(`I${r}`) : ''), notes: pj.str(`J${r}`), sort: projects.length,
    });
  }

  // ── Plans, Lessons & Contacts ──
  const pc = wb.sheet('Plans & Contacts');
  const contacts: Contact[] = [];
  const notes: Note[] = [];
  const addNote = (kind: Note['kind'], title: string, body: string, status: string | null = null) =>
    notes.push({ id: uuid(), property_id: pid, kind, title, body, status, sort: notes.length });
  const cHead = findRow(pc, 'Trade');
  const lessonsRow = findRow(pc, 'Lessons learned');
  const planRow = findRow(pc, 'The plan');
  const optionsRow = findRow(pc, 'Six options compared');
  const compareRow = pc.str(`A${optionsRow + 9}`) ? optionsRow + 9 : findRow(pc, '30-year comparison from 2026');
  const zipRow = findRow(pc, 'Orem neighborhoods by ZIP');
  for (let r = cHead + 1; r < (lessonsRow > 0 ? lessonsRow : cHead + 50); r++) {
    if (!pc.str(`A${r}`) && !pc.str(`B${r}`)) continue;
    contacts.push({ id: uuid(), property_id: pid, trade: pc.str(`A${r}`), name: pc.str(`B${r}`), phone: pc.str(`C${r}`), notes: pc.str(`D${r}`), sort: contacts.length });
    addList('trade', pc.str(`A${r}`));
  }
  if (lessonsRow > 0) for (let r = lessonsRow + 1; r < (planRow > 0 ? planRow : lessonsRow + 20); r++) if (pc.str(`B${r}`)) addNote('lesson', pc.str(`A${r}`), pc.str(`B${r}`));
  if (planRow > 0) for (let r = planRow + 1; r < (optionsRow > 0 ? optionsRow : planRow + 20); r++) if (pc.str(`B${r}`)) addNote('plan', pc.str(`A${r}`), pc.str(`B${r}`));
  if (optionsRow > 0) {
    const head = optionsRow + 1;
    const cols = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    const parts: string[] = [];
    for (let r = head + 1; r < head + 20 && pc.str(`A${r}`); r++) {
      parts.push(`${pc.str(`A${r}`)}\n` + cols.filter((c) => pc.str(`${c}${r}`)).map((c) => `• ${pc.str(`${c}${head}`)}: ${pc.str(`${c}${r}`)}`).join('\n'));
    }
    addNote('plan', pc.str(`A${optionsRow}`), parts.join('\n\n'));
  }
  const cmpRow = findRow(pc, '30-year comparison from 2026') > 0 ? findRow(pc, '30-year comparison from 2026') : compareRow;
  if (cmpRow > 0) {
    const lines: string[] = [];
    if (pc.str(`A${cmpRow + 1}`)) lines.push(pc.str(`A${cmpRow + 1}`));
    const hdr = cmpRow + 2;
    for (let r = hdr + 1; r < hdr + 12 && (pc.str(`A${r}`) || pc.str(`E${r}`)); r++) {
      if (pc.str(`A${r}`)) lines.push(`${pc.str(`A${r}`)}: ${pc.str(`B${hdr}`)} ${pc.str(`B${r}`)} · ${pc.str(`C${hdr}`)} ${pc.str(`C${r}`)}`);
    }
    const assumptions = [];
    for (let r = hdr + 1; r < hdr + 12; r++) if (pc.str(`E${r}`)) assumptions.push(`• ${pc.str(`E${r}`)}`);
    if (assumptions.length) lines.push(`${pc.str(`E${hdr}`) || 'Assumptions'}:\n${assumptions.join('\n')}`);
    addNote('plan', pc.str(`A${cmpRow}`), lines.join('\n'));
  }
  if (zipRow > 0) {
    const lines = [];
    for (let r = zipRow + 1; r < zipRow + 20 && pc.str(`A${r}`); r++) lines.push(`${pc.str(`A${r}`)}: ${pc.str(`B${r}`)}`);
    addNote('note', pc.str(`A${zipRow}`), lines.join('\n\n'));
  }

  // ── Move-Out Plan: the "before anyone moves out" checks and the what-if defaults ──
  const mo = wb.sheet('Move-Out Plan');
  const chkRow = findRow(mo, 'Check');
  if (chkRow > 0) for (let r = chkRow + 1; r < chkRow + 30 && mo.str(`A${r}`); r++) addNote('check', mo.str(`A${r}`), mo.str(`C${r}`), mo.str(`B${r}`) || 'To do');
  const moveDefaults: { room: string; month: number | null; rent_cents: number }[] = [];
  for (let r = 6; r <= 9; r++) {
    const m = mo.str(`A${r}`).match(/^(\w+) moves out/i);
    if (!m) continue;
    const person = personByName(m[1]);
    const room = rooms.find((x) => x.owner_person_id === person?.id);
    if (room) moveDefaults.push({ room: room.id, month: monthFromName(mo.str(`B${r}`)), rent_cents: cents(mo.num(`C${r}`)) ?? 0 });
  }
  property.facts.moveout_defaults = JSON.stringify(moveDefaults);
  const moveNotes = [mo.str('F6'), mo.str('F7'), mo.str('A25')].filter(Boolean);
  if (moveNotes.length) addNote('note', 'Move-out plan notes', moveNotes.join('\n'));

  // ── Cash Flow scenarios ──
  const cf = wb.sheet('Cash Flow');
  const scenarios: Scenario[] = [];
  const rentRows: number[] = [];
  for (let r = findRow(cf, 'Room rents') + 1; r < 40 && cf.str(`A${r}`) && cf.str(`A${r}`) !== 'Rooms rented'; r++) rentRows.push(r);
  const costStart = findRow(cf, 'Monthly running costs');
  const costRows: number[] = [];
  for (let r = costStart + 1; r < 60 && cf.str(`A${r}`) && !/^total/i.test(cf.str(`A${r}`)); r++) costRows.push(r);
  const rowOf = (label: string) => findRow(cf, label);
  const cfNotes: string[] = [];
  for (let r = 5; r <= 60; r++) if (cf.str(`G${r}`) && r !== 4) cfNotes.push(`${cf.str(`A${r}`)}: ${cf.str(`G${r}`)}`);
  ['B', 'C', 'D', 'E', 'F'].forEach((c, i) => {
    const name = cf.str(`${c}4`);
    if (!name) return;
    const costs = costRows.filter((r) => !/property management/i.test(cf.str(`A${r}`))).map((r) => ({ label: cf.str(`A${r}`), cents: cents(cf.num(`${c}${r}`)) ?? 0 }));
    const mgmtRow = costRows.find((r) => /property management/i.test(cf.str(`A${r}`)));
    if (mgmtRow) costs.unshift({ label: cf.str(`A${mgmtRow}`), cents: cents(cf.num(`${c}${mgmtRow}`)) ?? 0 });
    const data: ScenarioData = {
      rents: rentRows.map((r) => ({ label: cf.str(`A${r}`), cents: cents(cf.num(`${c}${r}`)) ?? 0 })),
      vacancy_pct: pctNum(cf.num(`${c}${rowOf('Empty rooms and missed rent')}`)),
      management_pct: 0,
      costs,
      price_cents: cents(cf.num(`${c}${rowOf('Purchase price')}`)) ?? 0,
      down_pct: pctNum(cf.num(`${c}${rowOf('Down payment %')}`)),
      closing_cents: cents(cf.num(`${c}${rowOf('Closing costs and loan fees')}`)) ?? 0,
      rate_pct: pctNum(cf.num(`${c}${rowOf('Interest rate')}`)),
      years: cf.num(`${c}${rowOf('Years')}`) ?? 30,
      mortgage_insurance_cents: cents(cf.num(`${c}${rowOf('Mortgage insurance')}`)) ?? 0,
    };
    scenarios.push({ id: uuid(), property_id: pid, name, data, notes: i === 0 ? cfNotes.join('\n') : '', sort: i });
  });

  const data: PropertyData = {
    property, people, years, categories, lists, rooms, rentChanges, rentMonths, bills, billMonths, expenses, paybacks,
    trips, investments, homeValues, projects, contacts, notes, scenarios,
  };

  // ── What the sheet itself says, to compare after import ──
  const checks: SheetCheck[] = [];
  const add = (key: string, label: string, v: number | null | undefined, isCount = false) => {
    if (v != null) checks.push({ key, label, sheet: isCount ? v : rnd(v * 100), isCount });
  };
  add('settle.carry', `Settle Up: carried from ${year - 1}`, su.num('G5'));
  add('settle.end', 'Settle Up: running balance at the end of December', su.num(`G${findRow(su, 'Dec')}`));
  const totalRow = rExp + 1 + rooms.length;
  rooms.forEach((room, i) => add(`rent.room.${room.id}`, `Rent expected for the year: ${rb.str(`A${rExp + 1 + i}`)}`, rb.num(`N${rExp + 1 + i}`)));
  add('rent.total', 'Rent expected for the year: all rooms', rb.num(`N${totalRow}`));
  const resultRow = findRow(rb, 'Rent', findRow(rb, 'Result: typed amounts where you have them, expected amounts where you do not'));
  add('rent.result', 'Rent for the year (typed where you have it, expected elsewhere)', rb.num(`N${resultRow}`));
  add('bills.result', 'Bills for the year (typed where you have them, expected elsewhere)', rb.num(`N${resultRow + 1}`));
  add('leftover', 'House left over or (short) for the year', rb.num(`N${resultRow + 2}`));
  const toFinish = wb.sheet('Dashboard').str('D4').match(/(\d+)/);
  if (toFinish) add('expenses.finish', 'Expense entries still missing info', Number(toFinish[1]), true);
  const hiTotals = findRow(hi, 'Improvement', 4, 20, 'G');
  ['Improvement', 'Repair', 'Furniture & appliances', 'Down payment & closing'].forEach((k, i) => add(`invest.${k}`, `Home Investment: ${k}`, hi.num(`H${hiTotals + i}`)));
  add('invest.total', 'Home Investment: total', hi.num(`H${hiTotals + 4}`));
  add('projects.open', 'Open projects', pj.num('B4'), true);
  add('projects.estimates', 'Open project estimates', pj.num('G4'));
  const ts = wb.sheet('Tax Summary');
  add('tax.interest', 'Tax summary: mortgage interest, full-year estimate', ts.num(`D${findRow(ts, 'Mortgage interest')}`));
  add('tax.costs', 'Tax summary: total costs before depreciation, full-year estimate', ts.num(`D${findRow(ts, 'Total costs before depreciation')}`));
  add('tax.profit', 'Tax summary: estimated rental profit or (loss)', ts.num(`D${findRow(ts, 'Estimated rental profit or (loss)')}`));
  add('mileage.value', 'Mileage value so far', mi.num('J5'));
  add('equity.start', `Home Stats: equity at the end of ${year - 1}`, stats.num('G7'));
  scenarios.forEach((s, i) => add(`scenario.${s.id}`, `Cash flow per month: ${s.name}`, cf.num(`${['B', 'C', 'D', 'E', 'F'][i]}${rowOf('Monthly cash flow')}`)));

  const summary = [
    { label: 'Owners', count: people.length },
    { label: 'Rooms', count: rooms.length },
    { label: 'Bills', count: bills.length },
    { label: 'Categories', count: categories.length },
    { label: 'Expense entries', count: expenses.length },
    { label: 'Paybacks', count: paybacks.length },
    { label: 'Drives', count: trips.length },
    { label: 'Home investment items', count: investments.length },
    { label: 'Projects', count: projects.length },
    { label: 'Contacts', count: contacts.length },
    { label: 'Plans, lessons & notes', count: notes.length },
    { label: 'Cash-flow scenarios', count: scenarios.length },
  ];
  return { data, year, personNames, checks, summary };
}

/** The app's own figure for a check, computed from what is now in the database. */
export function computeCheck(key: string, d: PropertyData, year: number): number | null {
  const y = buildYear(d, year);
  const ppl = y.people;
  const twoOwnerBalance = (b: Record<string, number>) => (ppl.length ? b[ppl[0].id] ?? 0 : 0); // + means the first owner is owed
  if (key === 'settle.carry') return twoOwnerBalance(y.settle.carry);
  if (key === 'settle.end') return twoOwnerBalance(y.settle.months[11].balance);
  if (key.startsWith('rent.room.')) {
    const id = key.slice('rent.room.'.length);
    return y.months.reduce((a, mv) => a + (mv.rooms.find((r) => r.room.id === id)?.expected ?? 0), 0);
  }
  if (key === 'rent.total') return y.totals.rentExpected;
  if (key === 'rent.result') return y.totals.rentUsed;
  if (key === 'bills.result') return y.totals.billsUsed;
  if (key === 'leftover') return y.totals.leftover;
  if (key === 'expenses.finish') return y.toFinish.length;
  if (key.startsWith('invest.')) {
    const t = investmentTotals(d);
    return key === 'invest.total' ? t.total : t.byKind[key.slice(7)] ?? 0;
  }
  if (key === 'projects.open' || key === 'projects.estimates') {
    const open = openStatuses(d);
    const ps = d.projects.filter((p) => open.has(p.status));
    return key === 'projects.open' ? ps.length : ps.reduce((a, p) => a + (p.estimate_cents ?? 0), 0);
  }
  if (key.startsWith('tax.')) {
    const t = taxSummary(d, y);
    if (key === 'tax.interest') return t.costs.find((c) => c.key === 'Mortgage interest')!.estimate;
    if (key === 'tax.costs') return t.totalCosts.estimate;
    return t.profit.estimate;
  }
  if (key === 'mileage.value') return y.mileage.valueCents;
  if (key === 'equity.start') {
    const end = monthKey(year - 1, 12);
    return equitySeries(d, end).find((p) => p.key === end)?.equity ?? null;
  }
  if (key.startsWith('scenario.')) {
    const s = d.scenarios.find((x) => x.id === key.slice(9));
    return s ? scenarioResult(s.data, ppl).monthly : null;
  }
  return null;
}

export { projectSpent };

// ── Personal Taxes & Investing (each person imports their own) ──

const SECTION_HEADERS: Record<string, PersonalSection> = {
  income: 'income',
  'tax already withheld from pay': 'withheld',
  'refunds and filing': 'refund',
  'keep track of': 'track',
};
const SKIP_LABELS = /^(total income|total refund|rental profit or \(loss\), your half)$/i;
const TEXT_LABELS = /^(filed with|date accepted|marriage date)/i;

export function importPersonal(wb: Workbook, personName: string, allNames: string[]): PersonalBundle {
  const s = wb.sheet('Personal Taxes & Investing');
  const cols: { c: string; year: number }[] = [];
  for (let i = 1; i < 20; i++) {
    const h = s.str(`${col(i)}4`);
    const m = h.match(/^(.*)\s(\d{4})$/);
    if (m && m[1].trim().toLowerCase() === personName.toLowerCase()) cols.push({ c: col(i), year: Number(m[2]) });
  }
  const noteCol = (() => {
    for (let i = 1; i < 20; i++) if (s.str(`${col(i)}4`).toLowerCase() === 'notes') return col(i);
    return 'H';
  })();
  const allValueCols: string[] = [];
  for (let i = 1; i < 20; i++) if (/\d{4}$/.test(s.str(`${col(i)}4`))) allValueCols.push(col(i));
  const others = allNames.filter((n) => n.toLowerCase() !== personName.toLowerCase());
  const lines: Omit<PersonalLine, 'owner'>[] = [];
  const totalIncome: Record<number, number> = {};
  let section: PersonalSection | null = null;
  const investRow = findRow(s, 'Investing');
  for (let r = 5; r < (investRow > 0 ? investRow : 60); r++) {
    const label = s.str(`A${r}`);
    if (!label) continue;
    const head = SECTION_HEADERS[label.toLowerCase()];
    if (head) {
      section = head;
      continue;
    }
    if (/^total income$/i.test(label)) cols.forEach(({ c, year }) => (totalIncome[year] = cents(s.num(`${c}${r}`)) ?? 0));
    if (!section || SKIP_LABELS.test(label)) continue;
    const sec: PersonalSection = section === 'refund' && TEXT_LABELS.test(label) ? 'filing' : section;
    const note = s.str(`${noteCol}${r}`);
    const anyoneHasValue = allValueCols.some((c) => s.get(`${c}${r}`) != null);
    const mentionsOtherOnly = others.some((o) => note.includes(o)) && !note.includes(personName);
    cols.forEach(({ c, year }, idx) => {
      const raw = s.get(`${c}${r}`);
      const isText = TEXT_LABELS.test(label);
      const firstWithValue = cols.find((x) => s.get(`${x.c}${r}`) != null)?.year;
      const attachNote = note && !mentionsOtherOnly && ((raw != null && firstWithValue === year) || (!anyoneHasValue && idx === cols.length - 1) || (!anyoneHasValue && sec === 'track'));
      lines.push({
        id: uuid(), year, section: sec, label,
        amount_cents: isText ? null : cents(s.num(`${c}${r}`)),
        text_value: isText ? (typeof raw === 'number' && /date/i.test(label) ? serialToDate(raw) : raw == null ? '' : String(raw)) : '',
        note: attachNote ? note : '', sort: r,
      });
    });
  }
  const accounts: Omit<InvestingAccount, 'owner'>[] = [];
  if (investRow > 0) {
    for (let r = investRow + 2; r < investRow + 40; r++) {
      const account = s.str(`A${r}`);
      if (!account || /^total$/i.test(account)) continue;
      if (s.str(`B${r}`) && s.str(`B${r}`).toLowerCase() !== personName.toLowerCase()) continue;
      accounts.push({
        id: uuid(), year: cols[cols.length - 1]?.year ?? new Date().getFullYear(), account, kind: s.str(`C${r}`) || 'Other',
        value_start_cents: cents(s.num(`D${r}`)), added_cents: cents(s.num(`E${r}`)), value_now_cents: cents(s.num(`F${r}`)),
        notes: s.str(`H${r}`), sort: accounts.length,
      });
    }
  }
  return { lines, accounts, years: cols.map((c) => c.year), totalIncome };
}

/** Where the sheet-vs-app check list is kept on this device after an import. */
export const CHECKS_KEY = (pid: string) => `sheet-checks:${pid}`;
