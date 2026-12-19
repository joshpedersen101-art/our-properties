-- Checks the security rules with three users: Josh (creates), Kendall (joins), Stranger (never joins).
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','josh@x'),('00000000-0000-0000-0000-00000000000b','kendall@x'),('00000000-0000-0000-0000-00000000000c','stranger@x');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create table public._results (name text, ok boolean);
grant insert on public._results to authenticated;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into properties (id, nickname) values ('11111111-1111-1111-1111-111111111111', 'Test house');
insert into people (id, property_id, name, ownership_pct, user_id) values
  ('22222222-2222-2222-2222-22222222222a','11111111-1111-1111-1111-111111111111','Josh',50,'00000000-0000-0000-0000-00000000000a'),
  ('22222222-2222-2222-2222-22222222222b','11111111-1111-1111-1111-111111111111','Kendall',50,null);
insert into expenses (property_id, description, amount_cents) values ('11111111-1111-1111-1111-111111111111','Sprinkler heads',3194);
insert into personal_lines (year, section, label, amount_cents) values (2025,'income','Wages: GPS',502575);
insert into storage.objects (bucket_id, name) values ('receipts','11111111-1111-1111-1111-111111111111/a.jpg');
insert into _results select 'josh sees own expense', (select count(*) from expenses) = 1;

-- Stranger sees nothing and cannot write.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into _results select 'stranger sees no property', (select count(*) from properties) = 0;
insert into _results select 'stranger sees no expenses', (select count(*) from expenses) = 0;
insert into _results select 'stranger sees no personal', (select count(*) from personal_lines) = 0;
insert into _results select 'stranger sees no receipts', (select count(*) from storage.objects) = 0;
do $$ begin
  insert into expenses (property_id, description) values ('11111111-1111-1111-1111-111111111111','hack');
  insert into _results values ('stranger cannot add expense', false);
exception when insufficient_privilege then insert into _results values ('stranger cannot add expense', true); end $$;
update expenses set amount_cents = 1;  -- silently affects 0 rows
do $$ begin
  insert into storage.objects (bucket_id, name) values ('receipts','11111111-1111-1111-1111-111111111111/evil.jpg');
  insert into _results values ('stranger cannot upload receipt', false);
exception when insufficient_privilege then insert into _results values ('stranger cannot upload receipt', true); end $$;
do $$ begin
  perform join_property('WRONGCODE');
  insert into _results values ('bad invite code refused', false);
exception when others then insert into _results values ('bad invite code refused', true); end $$;

-- Kendall joins with the real code and claims the Kendall person.
reset role;
select invite_code as code from properties \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'preview shows 2 owners', (select count(*) from preview_invite(:'code')) = 2;
select join_property(:'code', '22222222-2222-2222-2222-22222222222b');
insert into _results select 'kendall sees expense', (select count(*) from expenses) = 1;
insert into _results select 'kendall linked to person', (select user_id from people where name='Kendall') = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'kendall sees receipt', (select count(*) from storage.objects) = 1;
insert into _results select 'kendall cannot see josh personal', (select count(*) from personal_lines) = 0;
insert into _results select 'partners lists josh', (select count(*) from my_partners()) = 1;
update expenses set amount_cents = 3200;
insert into personal_lines (year, section, label, amount_cents) values (2025,'refund','Federal refund',46400);

-- Josh sees Kendall's edit but not Kendall's personal rows; then Kendall shares.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select 'josh sees kendall edit', (select amount_cents from expenses) = 3200;
insert into _results select 'josh cannot see kendall personal', (select count(*) from personal_lines) = 1;
update personal_lines set amount_cents = 0 where label = 'Federal refund'; -- not his: 0 rows
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'josh could not change kendall personal', (select amount_cents from personal_lines) = 46400;
insert into personal_shares (viewer) values ('00000000-0000-0000-0000-00000000000a');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select 'after sharing josh sees kendall personal', (select count(*) from personal_lines) = 2;

-- Anonymous visitors get nothing at all.
reset role; set role anon;
do $$ begin
  perform count(*) from public.expenses;
  insert into public._results values ('anon blocked', false);
exception when insufficient_privilege then reset role; insert into public._results values ('anon blocked', true); end $$;
reset role;
select name, case when ok then 'PASS' else 'FAIL' end from _results;
select count(*) filter (where not ok) as failures from _results;

-- A second property Josh creates with Kendall as an owner: Kendall gets access; the stranger cannot be added.
truncate _results;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into properties (id, nickname) values ('33333333-3333-3333-3333-333333333333', 'Second home');
insert into people (property_id, name, ownership_pct, user_id) values
  ('33333333-3333-3333-3333-333333333333','Josh',50,'00000000-0000-0000-0000-00000000000a'),
  ('33333333-3333-3333-3333-333333333333','Kendall',40,'00000000-0000-0000-0000-00000000000b'),
  ('33333333-3333-3333-3333-333333333333','Stranger',10,'00000000-0000-0000-0000-00000000000c');
select add_owner_members('33333333-3333-3333-3333-333333333333');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'kendall sees second home', (select count(*) from properties where nickname='Second home') = 1;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into _results select 'stranger not added to second home', (select count(*) from properties) = 0;
do $$ begin
  perform add_owner_members('33333333-3333-3333-3333-333333333333');
  insert into _results values ('stranger cannot call add_owner_members', false);
exception when others then insert into _results values ('stranger cannot call add_owner_members', true); end $$;
reset role;
select name, case when ok then 'PASS' else 'FAIL' end from _results;
