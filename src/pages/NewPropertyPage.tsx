import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Field, MoneyInput, NumberInput, Page } from '../components/ui';
import { blankProperty, writeProperty } from '../lib/newProperty';
import { useStore } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';
import { payment } from '../lib/money';

/** Add a property on one screen. Everything else can be filled in later in Setup. */
export function NewPropertyPage() {
  const { userId, data, refreshProperties, setPropertyId, properties } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [nickname, setNickname] = useState('');
  const [address, setAddress] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [bedrooms, setBedrooms] = useState<number | null>(3);
  const [loan, setLoan] = useState<number | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  const [owners, setOwners] = useState(() =>
    data?.people.length ? data.people.map((p) => ({ name: p.name, pct: p.ownership_pct, userId: p.user_id })) : [{ name: '', pct: 50, userId: userId as string | null }, { name: '', pct: 50, userId: null }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totalPct = owners.reduce((a, o) => a + (o.pct || 0), 0);

  const create = async () => {
    setError(null);
    if (!nickname.trim()) return setError('Give it a nickname.');
    if (owners.some((o) => !o.name.trim())) return setError('Every owner needs a name.');
    if (Math.abs(totalPct - 100) > 0.01) return setError('Ownership has to add up to 100%.');
    setBusy(true);
    try {
      const d = blankProperty(
        {
          nickname: nickname.trim(), address: address.trim(), purchase_price_cents: price, purchase_date: date || null,
          bedrooms: bedrooms ?? 1, loan_start_balance_cents: loan, loan_rate_pct: rate, loan_term_years: 30,
          loan_payment_cents: loan && rate != null ? payment(loan, rate, 30) : null,
        },
        owners.map((o) => ({ name: o.name.trim(), pct: o.pct, userId: o.userId })),
        userId,
        data,
      );
      await writeProperty(d);
      await refreshProperties();
      setPropertyId(d.property.id);
      toast.show('Property added');
      nav('/setup');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Add a property" intro="The basics on one screen. Add rooms, bills and loan details in Setup afterwards." back={properties.length ? true : '/'}>
      <div className="card">
        <Field label="Nickname"><input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Second home" /></Field>
        <Field label="Address"><input value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" /></Field>
        <div className="grid2">
          <Field label="Purchase price"><MoneyInput value={price} onChange={setPrice} /></Field>
          <Field label="Purchase date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Loan amount"><MoneyInput value={loan} onChange={setLoan} /></Field>
          <Field label="Interest rate"><NumberInput value={rate} onChange={setRate} suffix="%" /></Field>
          <Field label="Bedrooms" hint="Used for the rental share"><NumberInput value={bedrooms} onChange={setBedrooms} /></Field>
        </div>
      </div>
      <div className="card">
        <h2>Owners</h2>
        {owners.map((o, i) => (
          <div className="row gap" key={i}>
            <input className="grow" value={o.name} placeholder={`Owner ${i + 1}`} onChange={(e) => setOwners(owners.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <div style={{ width: 110 }}><NumberInput value={o.pct} onChange={(n) => setOwners(owners.map((x, j) => (j === i ? { ...x, pct: n ?? 0 } : x)))} suffix="%" /></div>
            {owners.length > 1 && <button className="icon-btn small" aria-label="Remove owner" onClick={() => setOwners(owners.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button className="link-btn" onClick={() => setOwners([...owners, { name: '', pct: 0, userId: null }])}>➕ Add an owner</button>
        <p className={`small ${Math.abs(totalPct - 100) > 0.01 ? 'error' : 'muted'}`}>Adds up to {totalPct}%</p>
      </div>
      {error && <p className="error">{error}</p>}
      <button className="btn block" disabled={busy} onClick={create}>{busy ? 'Adding…' : 'Add property'}</button>
    </Page>
  );
}
