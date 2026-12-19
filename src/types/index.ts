// Row types, matching the database tables (supabase/migrations/0001_init.sql).
// Money is always whole cents (`*_cents`). Dates are 'YYYY-MM-DD' strings; months are the 1st ('YYYY-MM-01').

export type ID = string;

export interface Property {
  id: ID;
  nickname: string;
  address: string;
  purchase_date: string | null;
  purchase_price_cents: number | null;
  land_value_cents: number | null;
  bedrooms: number;
  depreciation_years: number;
  lender: string;
  loan_start_balance_cents: number | null;
  loan_rate_pct: number | null;
  loan_term_years: number | null;
  loan_payment_cents: number | null;
  loan_first_payment: string | null;
  escrow_tax_cents: number;
  escrow_insurance_cents: number;
  escrow_pmi_cents: number;
  full_payment_cents: number | null;
  value_haircut_pct: number;
  redfin_url: string;
  facts: Record<string, string | number | null>;
  invite_code: string;
  created_by: ID;
  created_at?: string;
}

export interface Person {
  id: ID;
  property_id: ID;
  name: string;
  ownership_pct: number;
  user_id: ID | null;
  sort: number;
}

export interface PropertyYear {
  id: ID;
  property_id: ID;
  year: number;
  goal_per_person_cents: number;
  mileage_rate_cents: number;
  carry: Record<ID, number>;
  form_interest_cents: number | null;
  form_property_tax_cents: number | null;
  form_insurance_cents: number | null;
  form_pmi_cents: number | null;
  notes: string;
}

export type TaxTreatment = 'Deduct' | 'Depreciate' | 'Personal';

export interface Category {
  id: ID;
  property_id: ID;
  name: string;
  tax_treatment: TaxTreatment;
  tax_line: string;
  counts_toward_goal: boolean;
  description: string;
  sort: number;
}

export type ListKind = 'expense_area' | 'place' | 'project_status' | 'trade';
export type AreaRule = 'shared' | 'tenant' | 'ours';

export interface ListItem {
  id: ID;
  property_id: ID;
  kind: ListKind;
  label: string;
  rule: AreaRule | null;
  is_open: boolean;
  sort: number;
}

export interface Room {
  id: ID;
  property_id: ID;
  name: string;
  owner_person_id: ID | null;
  sort: number;
  active: boolean;
  notes: string;
}

export interface RentChange {
  id: ID;
  property_id: ID;
  room_id: ID;
  start_month: string;
  amount_cents: number;
  tenant: string;
  note: string;
}

export interface RentMonth {
  id: ID;
  property_id: ID;
  room_id: ID;
  month: string;
  received_cents: number | null;
  received_on: string | null;
  late: boolean;
  note: string;
}

export type BillKind = 'mortgage' | 'utility' | 'other';

export interface Bill {
  id: ID;
  property_id: ID;
  name: string;
  kind: BillKind;
  default_cents: number;
  sort: number;
  active: boolean;
  note: string;
}

export interface BillMonth {
  id: ID;
  property_id: ID;
  bill_id: ID;
  month: string;
  expected_cents: number | null;
  paid_cents: number | null;
  paid_on: string | null;
  note: string;
}

export interface Expense {
  id: ID;
  property_id: ID;
  spent_on: string | null;
  description: string;
  paid_by: ID | null;
  category_id: ID | null;
  amount_cents: number | null;
  area_id: ID | null;
  store: string;
  notes: string;
  receipt_path: string | null;
  project_id: ID | null;
  created_by?: ID | null;
  created_at?: string;
  updated_at?: string;
}

export interface Payback {
  id: ID;
  property_id: ID;
  paid_on: string;
  from_person: ID;
  to_person: ID;
  amount_cents: number;
  note: string;
}

export interface Trip {
  id: ID;
  property_id: ID;
  driven_on: string;
  driver: ID | null;
  purpose: string;
  route: string;
  miles: number;
}

export type InvestmentKind = 'Improvement' | 'Repair' | 'Furniture & appliances' | 'Down payment & closing';

export interface Investment {
  id: ID;
  property_id: ID;
  item: string;
  kind: InvestmentKind;
  place: string;
  cost_cents: number;
  done_on: string | null;
  notes: string;
  sort: number;
}

export interface HomeValue {
  id: ID;
  property_id: ID;
  month: string;
  redfin_cents: number | null;
  lender_balance_cents: number | null;
  extra_principal_cents: number | null;
  note: string;
}

export interface Project {
  id: ID;
  property_id: ID;
  status: string;
  title: string;
  place: string;
  when_text: string;
  target_month: number | null;
  who: string;
  estimate_cents: number | null;
  link: string;
  notes: string;
  sort: number;
}

export interface Contact {
  id: ID;
  property_id: ID;
  trade: string;
  name: string;
  phone: string;
  notes: string;
  sort: number;
}

export type NoteKind = 'plan' | 'lesson' | 'note' | 'check';

export interface Note {
  id: ID;
  property_id: ID;
  kind: NoteKind;
  title: string;
  body: string;
  status: string | null;
  sort: number;
}

export interface ScenarioLine {
  label: string;
  cents: number;
}

/** Everything inside is whole cents or a plain percent number (5 = 5%). */
export interface ScenarioData {
  rents: ScenarioLine[];
  vacancy_pct: number;
  management_pct: number;
  costs: ScenarioLine[];
  price_cents: number;
  down_pct: number;
  closing_cents: number;
  rate_pct: number;
  years: number;
  mortgage_insurance_cents: number;
}

export interface Scenario {
  id: ID;
  property_id: ID;
  name: string;
  data: ScenarioData;
  notes: string;
  sort: number;
}

export interface DealRoom {
  label: string;
  rent_cents: number;
  we_live_here: boolean;
}

export interface DealData {
  price_cents: number;
  down_pct: number;
  rate_pct: number;
  years: number;
  closing_cents: number;
  rehab_cents: number;
  rooms: DealRoom[];
  vacancy_pct: number;
  property_tax_cents: number; // per month
  insurance_cents: number; // per month
  hoa_cents: number; // per month
  utilities_cents: number; // per month, what we pay
  maintenance_pct: number;
  capex_pct: number;
  management_pct: number;
  house_hack: boolean;
}

export interface Deal {
  id: ID;
  created_by: ID;
  shared_with: ID[];
  name: string;
  address: string;
  link: string;
  status: string;
  notes: string;
  data: DealData;
  photo_paths: string[];
  bought_property_id: ID | null;
  created_at?: string;
}

export type PersonalSection = 'income' | 'withheld' | 'refund' | 'filing' | 'track';

export interface PersonalLine {
  id: ID;
  owner: ID;
  year: number;
  section: PersonalSection;
  label: string;
  amount_cents: number | null;
  text_value: string;
  note: string;
  sort: number;
}

export interface InvestingAccount {
  id: ID;
  owner: ID;
  year: number;
  account: string;
  kind: string;
  value_start_cents: number | null;
  added_cents: number | null;
  value_now_cents: number | null;
  notes: string;
  sort: number;
}

export interface PersonalShare {
  owner: ID;
  viewer: ID;
}

/** Everything that belongs to one property, loaded into memory. */
export interface PropertyData {
  property: Property;
  people: Person[];
  years: PropertyYear[];
  categories: Category[];
  lists: ListItem[];
  rooms: Room[];
  rentChanges: RentChange[];
  rentMonths: RentMonth[];
  bills: Bill[];
  billMonths: BillMonth[];
  expenses: Expense[];
  paybacks: Payback[];
  trips: Trip[];
  investments: Investment[];
  homeValues: HomeValue[];
  projects: Project[];
  contacts: Contact[];
  notes: Note[];
  scenarios: Scenario[];
}

/** Which database table each PropertyData list lives in. */
export const TABLE_OF = {
  people: 'people',
  years: 'property_years',
  categories: 'categories',
  lists: 'list_items',
  rooms: 'rooms',
  rentChanges: 'rent_changes',
  rentMonths: 'rent_months',
  bills: 'bills',
  billMonths: 'bill_months',
  expenses: 'expenses',
  paybacks: 'paybacks',
  trips: 'trips',
  investments: 'investments',
  homeValues: 'home_values',
  projects: 'projects',
  contacts: 'contacts',
  notes: 'notes',
  scenarios: 'scenarios',
} as const;

export type ListKey = keyof typeof TABLE_OF;
