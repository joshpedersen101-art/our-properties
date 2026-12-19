-- Our Properties: database setup.
-- Paste ALL of this into Supabase → SQL Editor → New query → Run. Safe to run once on a new project.
--
-- Money is always stored as whole cents (bigint), never as floating point.
-- Percents and rates use exact decimals (numeric).
-- Every table has Row Level Security: only the owners (members) of a property can read or
-- change that property's data, and personal tax rows are private to their owner unless shared.

create extension if not exists pgcrypto;

-- ───────────────────────── Profiles ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

-- ───────────────────────── Properties & owners ─────────────────────────
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  nickname text not null,
  address text not null default '',
  purchase_date date,
  purchase_price_cents bigint,
  land_value_cents bigint,
  bedrooms int not null default 1,
  depreciation_years numeric(5,2) not null default 27.5,
  lender text not null default '',
  loan_start_balance_cents bigint,
  loan_rate_pct numeric(7,4),            -- 5.5 means 5.5%
  loan_term_years int,
  loan_payment_cents bigint,             -- monthly principal + interest
  loan_first_payment date,               -- first of the month of the first payment
  escrow_tax_cents bigint not null default 0,       -- per month
  escrow_insurance_cents bigint not null default 0, -- per month
  escrow_pmi_cents bigint not null default 0,       -- per month
  full_payment_cents bigint,             -- what goes to the lender each month, escrow included
  value_haircut_pct numeric(5,2) not null default 3.5,
  redfin_url text not null default '',
  facts jsonb not null default '{}'::jsonb,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.property_members (
  property_id uuid not null references public.properties (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (property_id, user_id)
);

-- People who own a share of a property (and appear in "Paid by"). A person can exist
-- before they have an account; joining with the invite code links them.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  ownership_pct numeric(6,3) not null default 0,
  user_id uuid references auth.users (id) on delete set null,
  sort int not null default 0
);

-- Is the signed-in person an owner (member) of this property?
create or replace function public.is_member(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.property_members m where m.property_id = pid and m.user_id = auth.uid());
$$;

-- Turn text into a uuid, or null if it isn't one (used for storage folder names).
create or replace function public.try_uuid(t text) returns uuid
language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- Whoever creates a property becomes its first member.
create or replace function public.add_creator_as_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.property_members (property_id, user_id) values (new.id, new.created_by)
  on conflict do nothing;
  return new;
end $$;
create trigger properties_add_creator after insert on public.properties
  for each row execute function public.add_creator_as_member();

-- ───────────────────────── Per-year settings ─────────────────────────
create table public.property_years (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  year int not null,
  goal_per_person_cents bigint not null default 30000,
  mileage_rate_cents numeric(6,2) not null default 70,
  carry jsonb not null default '{}'::jsonb,       -- { person_id: cents they are owed going into the year }
  form_interest_cents bigint,                     -- Form 1098 box 1 (whole house)
  form_property_tax_cents bigint,
  form_insurance_cents bigint,
  form_pmi_cents bigint,
  notes text not null default '',
  unique (property_id, year)
);

-- ───────────────────────── Setup lists ─────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  tax_treatment text not null default 'Deduct' check (tax_treatment in ('Deduct', 'Depreciate', 'Personal')),
  tax_line text not null default 'Other',
  counts_toward_goal boolean not null default true,
  description text not null default '',
  sort int not null default 0
);

-- kind: expense_area (with rule shared/tenant/ours), place (rooms/areas of the home),
-- project_status (with is_open), trade.
create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  kind text not null check (kind in ('expense_area', 'place', 'project_status', 'trade')),
  label text not null,
  rule text check (rule in ('shared', 'tenant', 'ours')),
  is_open boolean not null default true,
  sort int not null default 0
);

-- ───────────────────────── Rooms, rent & bills ─────────────────────────
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  owner_person_id uuid references public.people (id) on delete set null, -- an owner lives here
  sort int not null default 0,
  active boolean not null default true,
  notes text not null default ''
);

-- Expected rent: a change takes effect in its start month and later months follow.
create table public.rent_changes (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  start_month date not null,
  amount_cents bigint not null default 0,
  tenant text not null default '',
  note text not null default ''
);

create table public.rent_months (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  month date not null,
  received_cents bigint,
  received_on date,
  late boolean not null default false,
  note text not null default '',
  unique (room_id, month)
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  kind text not null default 'utility' check (kind in ('mortgage', 'utility', 'other')),
  default_cents bigint not null default 0,
  sort int not null default 0,
  active boolean not null default true,
  note text not null default ''
);

create table public.bill_months (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  bill_id uuid not null references public.bills (id) on delete cascade,
  month date not null,
  expected_cents bigint,
  paid_cents bigint,
  paid_on date,
  note text not null default '',
  unique (bill_id, month)
);

-- ───────────────────────── Projects (before expenses, which can link to one) ─────────────────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  status text not null default 'To do',
  title text not null,
  place text not null default '',
  when_text text not null default '',
  target_month int check (target_month between 1 and 12),
  who text not null default '',
  estimate_cents bigint,
  link text not null default '',
  notes text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Expenses ─────────────────────────
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  spent_on date,
  description text not null default '',
  paid_by uuid references public.people (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  amount_cents bigint,
  area_id uuid references public.list_items (id) on delete set null,
  store text not null default '',
  notes text not null default '',
  receipt_path text,
  project_id uuid references public.projects (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.paybacks (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  paid_on date not null,
  from_person uuid not null references public.people (id) on delete cascade,
  to_person uuid not null references public.people (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text not null default ''
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  driven_on date not null,
  driver uuid references public.people (id) on delete set null,
  purpose text not null default '',
  route text not null default '',
  miles numeric(8,1) not null default 0
);

-- ───────────────────────── The home ─────────────────────────
create table public.investments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  item text not null,
  kind text not null default 'Improvement'
    check (kind in ('Improvement', 'Repair', 'Furniture & appliances', 'Down payment & closing')),
  place text not null default '',
  cost_cents bigint not null default 0,
  done_on date,
  notes text not null default '',
  sort int not null default 0
);

-- One row per month with whatever you know: Redfin estimate, the lender's balance, extra principal.
create table public.home_values (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  month date not null,
  redfin_cents bigint,
  lender_balance_cents bigint,
  extra_principal_cents bigint,
  note text not null default '',
  unique (property_id, month)
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  trade text not null default '',
  name text not null default '',
  phone text not null default '',
  notes text not null default '',
  sort int not null default 0
);

-- kind: plan, lesson, note, check (a to-do style check with a status, e.g. before moving out)
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  kind text not null default 'note' check (kind in ('plan', 'lesson', 'note', 'check')),
  title text not null default '',
  body text not null default '',
  status text,
  sort int not null default 0
);

create table public.scenarios (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  data jsonb not null default '{}'::jsonb, -- money inside is whole cents, percents are numbers like 5 for 5%
  notes text not null default '',
  sort int not null default 0
);

-- ───────────────────────── Deals (houses we might buy) ─────────────────────────
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shared_with uuid[] not null default '{}',
  name text not null,
  address text not null default '',
  link text not null default '',
  status text not null default 'Looking',
  notes text not null default '',
  data jsonb not null default '{}'::jsonb,
  photo_paths text[] not null default '{}',
  bought_property_id uuid references public.properties (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.can_see_deal(did uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.deals d where d.id = did and (d.created_by = auth.uid() or auth.uid() = any (d.shared_with)));
$$;

-- ───────────────────────── Personal taxes & investing (private) ─────────────────────────
create table public.personal_lines (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year int not null,
  section text not null check (section in ('income', 'withheld', 'refund', 'filing', 'track')),
  label text not null,
  amount_cents bigint,
  text_value text not null default '',
  note text not null default '',
  sort int not null default 0
);

create table public.investing_accounts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year int not null,
  account text not null,
  kind text not null default 'Brokerage',
  value_start_cents bigint,
  added_cents bigint,
  value_now_cents bigint,
  notes text not null default '',
  sort int not null default 0
);

create table public.personal_shares (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  viewer uuid not null references auth.users (id) on delete cascade,
  primary key (owner, viewer)
);

create or replace function public.can_see_personal(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select o = auth.uid() or exists (select 1 from public.personal_shares s where s.owner = o and s.viewer = auth.uid());
$$;

-- ───────────────────────── Helpful indexes ─────────────────────────
create index on public.property_members (user_id);
create index on public.people (property_id);
create index on public.expenses (property_id, spent_on);
create index on public.rent_months (property_id, month);
create index on public.bill_months (property_id, month);
create index on public.rent_changes (property_id);
create index on public.trips (property_id, driven_on);
create index on public.personal_lines (owner, year);

-- ───────────────────────── Row Level Security ─────────────────────────
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_members enable row level security;
alter table public.deals enable row level security;
alter table public.personal_lines enable row level security;
alter table public.investing_accounts enable row level security;
alter table public.personal_shares enable row level security;

-- Profiles: you can see your own and those of people you share a property with.
create policy "profiles read" on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.property_members a join public.property_members b on a.property_id = b.property_id
    where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy "profiles insert own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Properties
create policy "properties read" on public.properties for select to authenticated using (public.is_member(id) or created_by = auth.uid());
create policy "properties create" on public.properties for insert to authenticated with check (created_by = auth.uid());
create policy "properties update" on public.properties for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
create policy "properties delete" on public.properties for delete to authenticated using (public.is_member(id));

-- Members: see the members of your properties; leave a property yourself. Joining goes through join_property().
create policy "members read" on public.property_members for select to authenticated using (public.is_member(property_id));
create policy "members leave" on public.property_members for delete to authenticated using (user_id = auth.uid());

-- Every table that belongs to one property gets the same four rules.
do $$
declare t text;
begin
  foreach t in array array[
    'people', 'property_years', 'categories', 'list_items', 'rooms', 'rent_changes', 'rent_months',
    'bills', 'bill_months', 'projects', 'expenses', 'paybacks', 'trips', 'investments', 'home_values',
    'contacts', 'notes', 'scenarios'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owners read" on public.%I for select to authenticated using (public.is_member(property_id))', t);
    execute format('create policy "owners add" on public.%I for insert to authenticated with check (public.is_member(property_id))', t);
    execute format('create policy "owners change" on public.%I for update to authenticated using (public.is_member(property_id)) with check (public.is_member(property_id))', t);
    execute format('create policy "owners delete" on public.%I for delete to authenticated using (public.is_member(property_id))', t);
  end loop;
end $$;

-- Deals: the person who made it, plus anyone it is shared with.
create policy "deals read" on public.deals for select to authenticated using (created_by = auth.uid() or auth.uid() = any (shared_with));
create policy "deals add" on public.deals for insert to authenticated with check (created_by = auth.uid());
create policy "deals change" on public.deals for update to authenticated
  using (created_by = auth.uid() or auth.uid() = any (shared_with))
  with check (created_by = auth.uid() or auth.uid() = any (shared_with));
create policy "deals delete" on public.deals for delete to authenticated using (created_by = auth.uid());

-- Personal: only the owner changes it; the owner and anyone they shared with can read it.
create policy "personal read" on public.personal_lines for select to authenticated using (public.can_see_personal(owner));
create policy "personal add" on public.personal_lines for insert to authenticated with check (owner = auth.uid());
create policy "personal change" on public.personal_lines for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "personal delete" on public.personal_lines for delete to authenticated using (owner = auth.uid());
create policy "investing read" on public.investing_accounts for select to authenticated using (public.can_see_personal(owner));
create policy "investing add" on public.investing_accounts for insert to authenticated with check (owner = auth.uid());
create policy "investing change" on public.investing_accounts for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "investing delete" on public.investing_accounts for delete to authenticated using (owner = auth.uid());
create policy "shares read" on public.personal_shares for select to authenticated using (owner = auth.uid() or viewer = auth.uid());
create policy "shares add" on public.personal_shares for insert to authenticated with check (owner = auth.uid());
create policy "shares delete" on public.personal_shares for delete to authenticated using (owner = auth.uid());

-- Only signed-in people can reach the tables at all (and then RLS decides what they see).
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ───────────────────────── Functions the app calls ─────────────────────────

-- Join a property with its invite code. Optionally say which owner you are (e.g. "Kendall").
create or replace function public.join_property(code text, person uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  select id into pid from public.properties where invite_code = upper(trim(code));
  if pid is null then raise exception 'Invite code not found'; end if;
  insert into public.property_members (property_id, user_id) values (pid, auth.uid()) on conflict do nothing;
  if person is not null then
    update public.people set user_id = auth.uid()
     where id = person and property_id = pid and (user_id is null or user_id = auth.uid());
  end if;
  return pid;
end $$;

-- Before joining: the property's name and its owners, so you can pick which one you are.
create or replace function public.preview_invite(code text)
returns table (property_id uuid, nickname text, person_id uuid, person_name text, taken boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.nickname, pe.id, pe.name, pe.user_id is not null
  from public.properties p left join public.people pe on pe.property_id = p.id
  where auth.uid() is not null and p.invite_code = upper(trim(code))
  order by pe.sort;
$$;

-- Make a fresh invite code (e.g. if an old one was shared too widely).
create or replace function public.new_invite_code(pid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_member(pid) then raise exception 'Not allowed'; end if;
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update public.properties set invite_code = c where id = pid;
  return c;
end $$;

-- People you share at least one property with (for sharing deals and personal pages).
create or replace function public.my_partners() returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select distinct b.user_id, coalesce(nullif(pr.display_name, ''), pe.name, 'Partner')
  from public.property_members a
  join public.property_members b on a.property_id = b.property_id and b.user_id <> a.user_id
  left join public.profiles pr on pr.id = b.user_id
  left join public.people pe on pe.user_id = b.user_id and pe.property_id = a.property_id
  where a.user_id = auth.uid();
$$;

-- Give co-owners you already share a property with access to a new property they own part of
-- (for "Add a property" and "We bought it"). Only people linked to an account you already know count.
create or replace function public.add_owner_members(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(pid) then raise exception 'Not allowed'; end if;
  insert into public.property_members (property_id, user_id)
  select pid, pe.user_id from public.people pe
  where pe.property_id = pid and pe.user_id is not null
    and exists (select 1 from public.my_partners() mp where mp.user_id = pe.user_id)
  on conflict do nothing;
end $$;

revoke execute on all functions in schema public from anon, public;
grant execute on function public.join_property(text, uuid), public.preview_invite(text), public.new_invite_code(uuid),
  public.my_partners(), public.add_owner_members(uuid), public.is_member(uuid), public.can_see_deal(uuid), public.can_see_personal(uuid),
  public.try_uuid(text) to authenticated;

-- A harmless "are you there?" for the keep-awake job (free projects pause after a quiet week).
-- It reads no table and returns only the word ok, so it is safe for the public key to call.
create or replace function public.ping() returns text language sql stable as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;

-- ───────────────────────── Private file storage ─────────────────────────
-- Receipt photos live at receipts/<property id>/<file>. Deal photos at deal-photos/<deal id>/<file>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
       ('deal-photos', 'deal-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member(public.try_uuid((storage.foldername(name))[1])));
create policy "receipts add" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member(public.try_uuid((storage.foldername(name))[1])));
create policy "receipts change" on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and public.is_member(public.try_uuid((storage.foldername(name))[1])));
create policy "receipts delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.is_member(public.try_uuid((storage.foldername(name))[1])));
create policy "deal photos read" on storage.objects for select to authenticated
  using (bucket_id = 'deal-photos' and public.can_see_deal(public.try_uuid((storage.foldername(name))[1])));
create policy "deal photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'deal-photos' and public.can_see_deal(public.try_uuid((storage.foldername(name))[1])));
create policy "deal photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'deal-photos' and public.can_see_deal(public.try_uuid((storage.foldername(name))[1])));

-- ───────────────────────── Live sync ─────────────────────────
-- Changes are pushed to the other person's phone right away (RLS still decides who gets what).
alter publication supabase_realtime add table
  public.properties, public.people, public.property_years, public.categories, public.list_items,
  public.rooms, public.rent_changes, public.rent_months, public.bills, public.bill_months,
  public.projects, public.expenses, public.paybacks, public.trips, public.investments,
  public.home_values, public.contacts, public.notes, public.scenarios, public.deals,
  public.personal_lines, public.investing_accounts, public.property_members;
