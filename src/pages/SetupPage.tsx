import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card, DeleteButton, EditMoney, EditNumber, EditText, Field, Page, Segmented, Sheet, Toggle, uid } from '../components/ui';
import { useProperty, useStore } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';
import type { AreaRule, BillMonth, Category, ListItem, ListKind, PropertyYear, TaxTreatment } from '../types';
import { buildYear, DEPRECIATION_LINE, endingBalance, NOT_DEDUCTIBLE, TAX_LINES, whoOwes } from '../lib/calc';
import { MONTHS, monthKey } from '../lib/dates';
import { money, payment } from '../lib/money';
import * as db from '../lib/db';

/** Setup: change these once and the whole app follows. */
export function SetupPage() {
  const { data, y, year, setYear, save, saveMany, saveProperty, remove, userId, refreshProperties, setPropertyId } = useProperty();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const p = data.property;
  const [cat, setCat] = useState<Category | null>(null);
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [loc.hash]);

  const yr = data.years.find((r) => r.year === year);
  const people = y.people;
  const latest = Math.max(...data.years.map((r) => r.year), year);
  const pctTotal = people.reduce((a, x) => a + Number(x.ownership_pct), 0);

  const startYear = async () => {
    const next = latest + 1;
    const lastData = buildYear(data, latest);
    const last = data.years.find((r) => r.year === latest);
    const row: PropertyYear = {
      id: uid(), property_id: p.id, year: next, goal_per_person_cents: last?.goal_per_person_cents ?? 30000,
      mileage_rate_cents: last?.mileage_rate_cents ?? 70, carry: endingBalance(lastData),
      form_interest_cents: null, form_property_tax_cents: null, form_insurance_cents: null, form_pmi_cents: null, notes: '',
    };
    // Expected utility bills for the new year: last year's same month (what was paid, or expected).
    const billRows: BillMonth[] = [];
    for (const mv of lastData.months) {
      for (const b of mv.bills) {
        if (b.bill.kind === 'mortgage') continue;
        const key = monthKey(next, mv.m);
        if (data.billMonths.some((x) => x.bill_id === b.bill.id && x.month === key)) continue;
        billRows.push({ id: uid(), property_id: p.id, bill_id: b.bill.id, month: key, expected_cents: b.used, paid_cents: null, paid_on: null, note: '' });
      }
    }
    if (await save('years', row)) {
      await saveMany('billMonths', billRows);
      setYear(next);
      const owes = whoOwes(row.carry, people);
      toast.show(`Started ${next}. Carried over: ${owes.cents ? `${owes.text} ${money(owes.cents)}` : 'even'}. Check the mileage rate.`);
    }
  };

  const setCarry = (cents: number | null) => {
    if (!yr || people.length !== 2) return;
    const c = cents ?? 0;
    save('years', { ...yr, carry: { [people[0].id]: c, [people[1].id]: -c } });
  };

  const lists = (kind: ListKind) => data.lists.filter((l) => l.kind === kind).sort((a, b) => a.sort - b.sort);
  const addList = (kind: ListKind, extra: Partial<ListItem> = {}) =>
    save('lists', { id: uid(), property_id: p.id, kind, label: 'New', rule: kind === 'expense_area' ? 'shared' : null, is_open: true, sort: lists(kind).length, ...extra });

  const share = async () => {
    const link = `${location.origin}${location.pathname}#/join?code=${p.invite_code}`;
    const text = `Join "${p.nickname}" in Our Properties. Create your own account, then use invite code ${p.invite_code}: ${link}`;
    if (navigator.share) await navigator.share({ title: 'Our Properties invite', text }).catch(() => {});
    else {
      await navigator.clipboard?.writeText(text);
      toast.show('Invite copied. Paste it in a text.');
    }
  };

  return (
    <Page title="Setup" intro="Change these once and the whole app follows.">
      <Card title="Year" className="anchor">
        <div id="years" />
        <Field label="Year shown" hint="Each year starts with last year's ending balances carried over.">
          <Segmented options={[...data.years].sort((a, b) => a.year - b.year).map((r) => ({ value: r.year, label: String(r.year) }))} value={year} onChange={setYear} />
        </Field>
        <button className="btn secondary block" onClick={startYear}>➕ Start {latest + 1}</button>
        {yr ? (
          <>
            <div className="grid2 mt">
              <Field label="Spending goal per person, per month"><EditMoney value={yr.goal_per_person_cents} allowNull={false} onSave={(c) => save('years', { ...yr, goal_per_person_cents: c ?? 0 })} /></Field>
              <Field label={`IRS mileage rate for ${year}`} hint="Cents per mile. Update it when the IRS announces the new rate.">
                <EditNumber value={Number(yr.mileage_rate_cents)} suffix="¢" onSave={(n) => save('years', { ...yr, mileage_rate_cents: n ?? 0 })} />
              </Field>
            </div>
            {people.length === 2 && (
              <Field label={`Carried from ${year - 1}: what ${people[1].name} owes ${people[0].name}`} hint={`Negative means ${people[0].name} owes ${people[1].name}. Filled in automatically when you start a year.`}>
                <EditMoney value={Number(yr.carry?.[people[0].id] ?? 0)} onSave={setCarry} />
              </Field>
            )}
            {yr.notes && <details><summary>Notes for {year}</summary><p className="pre small">{yr.notes}</p></details>}
          </>
        ) : (
          <p className="warn-box">{year} hasn't been started for this property, so nothing is saved for it yet.</p>
        )}
      </Card>

      <Card title="Owners">
        {people.map((o) => (
          <div className="edit-row owner" key={o.id}>
            <EditText value={o.name} onSave={(v) => save('people', { ...o, name: v })} label="Name" />
            <div style={{ width: 120 }}><EditNumber value={Number(o.ownership_pct)} suffix="%" onSave={(n) => save('people', { ...o, ownership_pct: n ?? 0 })} /></div>
            <span className="small muted">{o.user_id ? (o.user_id === userId ? '✓ You' : '✓ Has an account') : 'No account yet'}</span>
          </div>
        ))}
        <p className={`small ${Math.abs(pctTotal - 100) > 0.01 ? 'error' : 'muted'}`}>Ownership adds up to {pctTotal}%. Shared costs and shortfalls are split by these.</p>
        <button className="link-btn" onClick={() => save('people', { id: uid(), property_id: p.id, name: 'New owner', ownership_pct: 0, user_id: null, sort: people.length })}>➕ Add an owner</button>
        <div className="invite">
          <span className="muted small">Invite code</span>
          <span className="code">{p.invite_code}</span>
          <div className="row gap wrap">
            <button className="btn small" onClick={share}>📨 Send invite</button>
            <button className="btn secondary small" onClick={async () => { const c = await db.rpc<string>('new_invite_code', { pid: p.id }); saveProperty({ invite_code: c }); toast.show('New code made. The old one no longer works.'); }}>New code</button>
          </div>
          <p className="muted small">Your co-owner creates their own account, then joins with this code and picks their name.</p>
        </div>
      </Card>

      <Card title="House and loan">
        <div className="grid2">
          <Field label="Nickname"><EditText value={p.nickname} onSave={(v) => saveProperty({ nickname: v })} /></Field>
          <Field label="Address"><EditText value={p.address} onSave={(v) => saveProperty({ address: v })} /></Field>
          <Field label="Purchase date"><input type="date" defaultValue={p.purchase_date ?? ''} onBlur={(e) => e.target.value !== (p.purchase_date ?? '') && saveProperty({ purchase_date: e.target.value || null })} /></Field>
          <Field label="Purchase price"><EditMoney value={p.purchase_price_cents} onSave={(c) => saveProperty({ purchase_price_cents: c })} /></Field>
          <Field label="Land value" hint="From your county property tax notice. Needed for depreciation, because land doesn't wear out.">
            <EditMoney value={p.land_value_cents} onSave={(c) => saveProperty({ land_value_cents: c })} />
          </Field>
          <Field label="Bedrooms" hint="Rooms rented ÷ bedrooms = the rental share."><EditNumber value={p.bedrooms} onSave={(n) => saveProperty({ bedrooms: Math.max(1, Math.round(n ?? 1)) })} /></Field>
          <Field label="Years to depreciate the house" hint="27.5 for a residential rental."><EditNumber value={Number(p.depreciation_years)} onSave={(n) => saveProperty({ depreciation_years: n ?? 27.5 })} /></Field>
        </div>
        <h3>Loan</h3>
        <div className="grid2">
          <Field label="Lender"><EditText value={p.lender} onSave={(v) => saveProperty({ lender: v })} /></Field>
          <Field label="Starting balance"><EditMoney value={p.loan_start_balance_cents} onSave={(c) => saveProperty({ loan_start_balance_cents: c })} /></Field>
          <Field label="Interest rate"><EditNumber value={p.loan_rate_pct} suffix="%" onSave={(n) => saveProperty({ loan_rate_pct: n })} /></Field>
          <Field label="Length in years"><EditNumber value={p.loan_term_years} onSave={(n) => saveProperty({ loan_term_years: n == null ? null : Math.round(n) })} /></Field>
          <Field label="First payment month"><input type="month" defaultValue={p.loan_first_payment?.slice(0, 7) ?? ''} onBlur={(e) => saveProperty({ loan_first_payment: e.target.value ? `${e.target.value}-01` : null })} /></Field>
          <Field label="Monthly principal and interest" hint={p.loan_start_balance_cents && p.loan_rate_pct != null && p.loan_term_years ? `Figured from the loan: ${money(payment(p.loan_start_balance_cents, Number(p.loan_rate_pct), p.loan_term_years))}` : undefined}>
            <EditMoney value={p.loan_payment_cents} onSave={(c) => saveProperty({ loan_payment_cents: c })} />
          </Field>
          <Field label="Property tax per month (escrow)"><EditMoney value={p.escrow_tax_cents} allowNull={false} onSave={(c) => saveProperty({ escrow_tax_cents: c ?? 0 })} /></Field>
          <Field label="Home insurance per month (escrow)"><EditMoney value={p.escrow_insurance_cents} allowNull={false} onSave={(c) => saveProperty({ escrow_insurance_cents: c ?? 0 })} /></Field>
          <Field label="Mortgage insurance per month"><EditMoney value={p.escrow_pmi_cents} allowNull={false} onSave={(c) => saveProperty({ escrow_pmi_cents: c ?? 0 })} /></Field>
          <Field label="Full monthly payment to the lender" hint="Escrow included. Escrow can change each year, so check your January statement.">
            <EditMoney value={p.full_payment_cents} onSave={(c) => saveProperty({ full_payment_cents: c })} />
          </Field>
        </div>
        {p.facts?.setup_notes && <details><summary>Where these numbers came from</summary><p className="pre small">{String(p.facts.setup_notes)}</p></details>}
      </Card>

      <Card title="Categories" action={<button className="btn small" onClick={() => setCat({ id: uid(), property_id: p.id, name: '', tax_treatment: 'Deduct', tax_line: 'Repairs', counts_toward_goal: true, description: '', sort: data.categories.length })}>Add</button>}>
        <p className="muted small">Each expense picks one. The category decides the tax treatment, the tax line and whether it counts toward the spending goal.</p>
        <div className="list">
          {[...data.categories].sort((a, b) => a.sort - b.sort).map((c) => (
            <button key={c.id} className="list-row" onClick={() => setCat(c)}>
              <span className="grow"><b>{c.name}</b><span className="muted small block">{c.tax_treatment} · {c.tax_line} · {c.counts_toward_goal ? 'Counts toward goal' : 'Not in the goal'}</span><span className="small muted block">{c.description}</span></span>
              <span aria-hidden>›</span>
            </button>
          ))}
        </div>
      </Card>

      <Card title="Area (for expenses)">
        <p className="muted small">Area decides how much of a cost counts for the rental.</p>
        {lists('expense_area').map((l) => (
          <div className="edit-row" key={l.id}>
            <EditText value={l.label} onSave={(v) => save('lists', { ...l, label: v })} label="Area name" />
            <select value={l.rule ?? 'shared'} onChange={(e) => save('lists', { ...l, rule: e.target.value as AreaRule })} aria-label="How much counts for the rental">
              <option value="shared">Rental share (rooms rented ÷ bedrooms)</option>
              <option value="tenant">All of it (a tenant's space)</option>
              <option value="ours">None of it (our own space)</option>
            </select>
            <DeleteButton small label="✕" onDelete={() => remove('lists', l.id)} />
          </div>
        ))}
        <button className="link-btn" onClick={() => addList('expense_area')}>➕ Add an area</button>
      </Card>

      <Card title="Paid by">
        <p className="muted small">The owners above. Add or rename them there.</p>
        <p>{people.map((x) => x.name).join(', ')}</p>
      </Card>

      <Card title="Project status">
        {lists('project_status').map((l) => (
          <div className="edit-row" key={l.id}>
            <EditText value={l.label} onSave={(v) => save('lists', { ...l, label: v })} label="Status" />
            <Toggle checked={l.is_open} onChange={(v) => save('lists', { ...l, is_open: v })} label="Still open" />
            <DeleteButton small label="✕" onDelete={() => remove('lists', l.id)} />
          </div>
        ))}
        <button className="link-btn" onClick={() => addList('project_status')}>➕ Add a status</button>
      </Card>

      <Card title="Places in the home">
        <p className="muted small">Used by Home investment and Projects.</p>
        {lists('place').map((l) => (
          <div className="edit-row" key={l.id}>
            <EditText value={l.label} onSave={(v) => save('lists', { ...l, label: v })} label="Place" />
            <DeleteButton small label="✕" onDelete={() => remove('lists', l.id)} />
          </div>
        ))}
        <button className="link-btn" onClick={() => addList('place')}>➕ Add a place</button>
      </Card>

      <Card title="Month">
        <p className="muted small">Always {MONTHS.join(', ')}. The month of an expense comes from its date.</p>
      </Card>

      <Card title="This property">
        <p className="muted small">Leaving removes it from your account only. Deleting removes it and all its data for every owner.</p>
        <div className="row gap wrap">
          <DeleteButton label="Leave this property" onDelete={async () => {
            await db.leaveProperty(p.id, userId);
            const rest = await refreshProperties();
            setPropertyId(rest[0]?.id ?? null);
            nav('/');
          }} />
          <DeleteButton label="Delete everything" onDelete={async () => {
            try {
              await db.remove('properties', p.id);
              const rest = await refreshProperties();
              setPropertyId(rest[0]?.id ?? null);
              toast.show('Property deleted');
              nav('/');
            } catch (e) {
              toast.show((e as Error).message, 'error');
            }
          }} />
        </div>
      </Card>

      <Sheet open={!!cat} onClose={() => setCat(null)} title={cat?.name || 'New category'}>
        {cat && <CategoryForm c={cat} onDone={() => setCat(null)} />}
      </Sheet>
    </Page>
  );
}

function CategoryForm({ c, onDone }: { c: Category; onDone: () => void }) {
  const { save, remove, data } = useStore();
  const [d, setD] = useState(c);
  const used = data?.expenses.filter((e) => e.category_id === c.id).length ?? 0;
  const lineOptions = d.tax_treatment === 'Deduct' ? TAX_LINES.map((t) => t.key) : d.tax_treatment === 'Depreciate' ? [DEPRECIATION_LINE] : [NOT_DEDUCTIBLE];
  return (
    <>
      <Field label="Name"><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
      <Field label="Tax treatment" hint="Deduct: a cost this year. Depreciate: written off over years. Personal: never in taxes.">
        <Segmented options={(['Deduct', 'Depreciate', 'Personal'] as TaxTreatment[]).map((t) => ({ value: t, label: t }))} value={d.tax_treatment}
          onChange={(t) => setD({ ...d, tax_treatment: t, tax_line: t === 'Deduct' ? (TAX_LINES.some((x) => x.key === d.tax_line) ? d.tax_line : 'Repairs') : t === 'Depreciate' ? DEPRECIATION_LINE : NOT_DEDUCTIBLE })} />
      </Field>
      <Field label="Tax line (Schedule E)">
        <select value={d.tax_line} onChange={(e) => setD({ ...d, tax_line: e.target.value })}>
          {lineOptions.map((l) => <option key={l} value={l}>{l}{TAX_LINES.find((t) => t.key === l) ? ` (line ${TAX_LINES.find((t) => t.key === l)!.line})` : ''}</option>)}
        </select>
      </Field>
      <Toggle checked={d.counts_toward_goal} onChange={(v) => setD({ ...d, counts_toward_goal: v })} label="Counts toward the spending goal" />
      <Field label="What goes here"><textarea rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
      <button className="btn block" disabled={!d.name.trim()} onClick={async () => { if (await save('categories', { ...d, name: d.name.trim() })) onDone(); }}>Save</button>
      {data?.categories.some((x) => x.id === c.id) && (
        used ? <p className="muted small">{used} expenses use this category, so it can't be deleted. Rename it instead.</p>
          : <DeleteButton onDelete={async () => { if (await remove('categories', c.id)) onDone(); }} />
      )}
    </>
  );
}
