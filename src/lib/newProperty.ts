// Creating a property: sensible starting lists (copied from the sheet's Setup tab), and writing a whole
// property to the database in the right order.
import type { Category, ListItem, Person, Property, PropertyData, PropertyYear } from '../types';
import { insert, rpc } from './db';
import { thisYear } from './dates';

const uuid = () => crypto.randomUUID();

export const DEFAULT_CATEGORIES: Omit<Category, 'id' | 'property_id' | 'sort'>[] = [
  { name: 'Repairs & maintenance', tax_treatment: 'Deduct', tax_line: 'Repairs', counts_toward_goal: true, description: 'Fixing what is already there: leaks, patching, sprinkler parts, paint touch-ups' },
  { name: 'Cleaning & yard care', tax_treatment: 'Deduct', tax_line: 'Cleaning & maintenance', counts_toward_goal: true, description: 'Dump runs, seed, weed control, cleaning' },
  { name: 'Supplies & small tools', tax_treatment: 'Deduct', tax_line: 'Supplies', counts_toward_goal: true, description: 'Screws, tape, blades, hand tools' },
  { name: 'Finding tenants', tax_treatment: 'Deduct', tax_line: 'Advertising', counts_toward_goal: true, description: 'Listings, applications, screening' },
  { name: 'Professional fees', tax_treatment: 'Deduct', tax_line: 'Legal & professional', counts_toward_goal: true, description: 'Tax preparer, legal, licenses' },
  { name: 'Other rental costs', tax_treatment: 'Deduct', tax_line: 'Other', counts_toward_goal: true, description: 'Anything else for the rental' },
  { name: 'Home improvement', tax_treatment: 'Depreciate', tax_line: 'Depreciation', counts_toward_goal: true, description: 'Upgrades that add value. Written off over years.' },
  { name: 'Appliances & furniture', tax_treatment: 'Depreciate', tax_line: 'Depreciation', counts_toward_goal: true, description: 'Fridge, shelves, TV, couches' },
  { name: 'Personal', tax_treatment: 'Personal', tax_line: 'Not deductible', counts_toward_goal: true, description: 'Dinners, trips, gifts, groceries. Counts in Settle Up, never in taxes.' },
];

export const DEFAULT_LISTS: Omit<ListItem, 'id' | 'property_id' | 'sort'>[] = [
  { kind: 'expense_area', label: 'Whole house', rule: 'shared', is_open: true },
  { kind: 'expense_area', label: 'Tenant area', rule: 'tenant', is_open: true },
  { kind: 'expense_area', label: 'Our space', rule: 'ours', is_open: true },
  ...['To do', 'In progress', 'Waiting'].map((label) => ({ kind: 'project_status' as const, label, rule: null, is_open: true })),
  ...['Done', 'Dropped'].map((label) => ({ kind: 'project_status' as const, label, rule: null, is_open: false })),
  ...['Kitchen', 'Bathrooms', 'Outdoors', 'Living room', 'Garage', 'Whole house'].map((label) => ({ kind: 'place' as const, label, rule: null, is_open: true })),
];

/** A fresh, empty property with starting lists. `from` copies categories and lists from an existing property. */
export function blankProperty(
  fields: Partial<Property> & { nickname: string },
  owners: { name: string; pct: number; userId?: string | null }[],
  userId: string,
  from?: PropertyData | null,
): PropertyData {
  const pid = uuid();
  const property: Property = {
    id: pid, address: '', purchase_date: null, purchase_price_cents: null, land_value_cents: null,
    bedrooms: 3, depreciation_years: 27.5, lender: '', loan_start_balance_cents: null, loan_rate_pct: null, loan_term_years: 30,
    loan_payment_cents: null, loan_first_payment: null, escrow_tax_cents: 0, escrow_insurance_cents: 0, escrow_pmi_cents: 0,
    full_payment_cents: null, value_haircut_pct: 3.5, redfin_url: '', facts: {}, invite_code: '', created_by: userId,
    ...fields,
  };
  const people: Person[] = owners.map((o, i) => ({ id: uuid(), property_id: pid, name: o.name, ownership_pct: o.pct, user_id: o.userId ?? null, sort: i }));
  const categories: Category[] = (from?.categories.length ? from.categories : DEFAULT_CATEGORIES.map((c, i) => ({ ...c, sort: i }) as Category))
    .map((c, i) => ({ ...c, id: uuid(), property_id: pid, sort: c.sort ?? i }));
  const lists: ListItem[] = (from?.lists.length ? from.lists.filter((l) => l.kind !== 'trade') : DEFAULT_LISTS.map((l, i) => ({ ...l, sort: i }) as ListItem))
    .map((l, i) => ({ ...l, id: uuid(), property_id: pid, sort: l.sort ?? i }));
  const prevYear = from?.years.length ? [...from.years].sort((a, b) => b.year - a.year)[0] : null;
  const years: PropertyYear[] = [{
    id: uuid(), property_id: pid, year: prevYear?.year ?? thisYear(), goal_per_person_cents: prevYear?.goal_per_person_cents ?? 30000,
    mileage_rate_cents: prevYear?.mileage_rate_cents ?? 70, carry: {}, form_interest_cents: null, form_property_tax_cents: null,
    form_insurance_cents: null, form_pmi_cents: null, notes: '',
  }];
  return {
    property, people, years, categories, lists, rooms: [], rentChanges: [], rentMonths: [], bills: [], billMonths: [], expenses: [],
    paybacks: [], trips: [], investments: [], homeValues: [], projects: [], contacts: [], notes: [], scenarios: [],
  };
}

/** Writes a whole property (new or imported) to the database, parents before children. */
export async function writeProperty(d: PropertyData, onStep?: (label: string) => void) {
  const { invite_code: _code, created_at: _c, ...prop } = d.property;
  void _code;
  void _c;
  onStep?.('Creating the property');
  await insert('properties', prop);
  const steps: [string, string, object[]][] = [
    ['Owners', 'people', d.people],
    ['Years', 'property_years', d.years],
    ['Categories', 'categories', d.categories],
    ['Lists', 'list_items', d.lists],
    ['Rooms', 'rooms', d.rooms],
    ['Rent changes', 'rent_changes', d.rentChanges],
    ['Rent received', 'rent_months', d.rentMonths],
    ['Bills', 'bills', d.bills],
    ['Bills by month', 'bill_months', d.billMonths],
    ['Projects', 'projects', d.projects],
    ['Expenses', 'expenses', d.expenses],
    ['Paybacks', 'paybacks', d.paybacks],
    ['Drives', 'trips', d.trips],
    ['Home investment', 'investments', d.investments],
    ['Home values', 'home_values', d.homeValues],
    ['Contacts', 'contacts', d.contacts],
    ['Plans and notes', 'notes', d.notes],
    ['Scenarios', 'scenarios', d.scenarios],
  ];
  for (const [label, table, rows] of steps) {
    if (!rows.length) continue;
    onStep?.(label);
    await insert(table, rows);
  }
  // Co-owners who already have an account (and share another home with you) get access right away.
  if (d.people.some((p) => p.user_id && p.user_id !== d.property.created_by)) await rpc('add_owner_members', { pid: d.property.id });
}

export async function joinProperty(code: string, personId: string | null) {
  return rpc<string>('join_property', { code, person: personId });
}
