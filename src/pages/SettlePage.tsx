import { useState } from 'react';
import { Card, DeleteButton, Field, M, MoneyInput, Page, Segmented, Sheet, uid } from '../components/ui';
import { useProperty } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';
import type { Payback, Person } from '../types';
import { whoOwes } from '../lib/calc';
import { MONTHS, niceDate, today, yearOf } from '../lib/dates';
import { money } from '../lib/money';

/** Settle up: who has paid more, and what it takes to even out, split by ownership. */
export function SettlePage() {
  const { data, y, year, save, remove } = useProperty();
  const toast = useToast();
  const people = y.people;
  const end = y.settle.months[11].balance;
  const nowM = yearOf(today()) === year ? Number(today().slice(5, 7)) : 12;
  const current = whoOwes(y.settle.months[nowM - 1].balance, people);
  const yearEnd = whoOwes(end, people);
  const [open, setOpen] = useState(false);
  const paybacks = data.paybacks.filter((p) => yearOf(p.paid_on) === year).sort((a, b) => b.paid_on.localeCompare(a.paid_on));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '?';
  const two = people.length === 2;
  const first = people[0];
  const second = people[1];

  return (
    <Page title="Settle up" intro="Who has paid more, and what it takes to even out. Personal items count here too; the monthly house shortfall does not.">
      <Card className="hero">
        <p className="hero-line">{current.cents ? <>{current.text}<br /><b className="hero-amount">{money(current.cents)}</b></> : <>You are even 🎉</>}</p>
        <p className="muted small">As of {MONTHS[nowM - 1]} {year}{yearEnd.cents !== current.cents ? `. By December, with expected entries: ${yearEnd.text} ${money(yearEnd.cents)}` : ''}.</p>
        <button className="btn block" onClick={() => setOpen(true)}>💸 Record a payback</button>
      </Card>

      <Card title="Month by month">
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>Month</th>
                {people.map((p) => <th key={p.id} className="num">{p.name} paid</th>)}
                {two && <th className="num">{second.name} owes {first.name} this month</th>}
                <th className="num">Paybacks</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr className="section">
                <td>From {year - 1}</td>
                {people.map((p) => <td key={p.id} />)}
                {two && <td />}
                <td />
                <td className="num">{bal(y.settle.carry)}</td>
              </tr>
              {y.settle.months.map((sm, i) => {
                const pb = two ? sm.paybacksIn[second.id] : 0;
                return (
                  <tr key={sm.m}>
                    <td>{MONTHS[i]}</td>
                    {people.map((p) => <td key={p.id} className="num"><M c={sm.paid[p.id]} /></td>)}
                    {two && <td className="num"><M c={sm.owedThisMonth[first.id]} /></td>}
                    <td className="num">{two ? (pb ? <span title={pb > 0 ? `${second.name} paid ${first.name}` : `${first.name} paid ${second.name}`}>{money(Math.abs(pb))} {pb > 0 ? '→' : '←'}</span> : '') : ''}</td>
                    <td className="num">{bal(sm.balance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          {two ? `The balance is what ${second.name} owes ${first.name}; a number in brackets means ${first.name} owes ${second.name}. ` : ''}
          Each month, whoever paid more than their {two ? `${first.ownership_pct}%` : 'ownership'} share of that month's expenses is owed the difference.
          Carry-over from {year - 1} is set in Setup.
        </p>
      </Card>

      <Card title="Payback log" action={<button className="btn small" onClick={() => setOpen(true)}>Add</button>}>
        {!paybacks.length ? <p className="muted">No paybacks in {year} yet.</p> : (
          <div className="list">
            {paybacks.map((p) => (
              <div key={p.id} className="list-row static">
                <span className="grow">
                  <b>{nameOf(p.from_person)} paid {nameOf(p.to_person)}</b>
                  <span className="muted small block">{niceDate(p.paid_on)}{p.note && ` · ${p.note}`}</span>
                </span>
                <span className="amount"><M c={p.amount_cents} /></span>
                <DeleteButton small label="✕" onDelete={async () => { if (await remove('paybacks', p.id)) toast.show('Payback deleted'); }} />
              </div>
            ))}
          </div>
        )}
      </Card>

      <Sheet open={open} onClose={() => setOpen(false)} title="Record a payback">
        <PaybackForm
          suggestion={current}
          people={people}
          year={year}
          propertyId={data.property.id}
          onSave={async (p) => {
            if (await save('paybacks', p)) {
              toast.show(`Recorded ${money(p.amount_cents)}`);
              setOpen(false);
            }
          }}
        />
      </Sheet>
    </Page>
  );

  function bal(b: Record<string, number>) {
    if (!two) return <span>{people.map((p) => `${p.name} ${money(b[p.id], { whole: true })}`).join(' · ')}</span>;
    const v = b[first.id] ?? 0;
    return <span className={v < 0 ? 'neg' : ''}>{v < 0 ? `(${money(-v)})` : money(v)}</span>;
  }
}

function PaybackForm({ suggestion, onSave, people, year, propertyId }: {
  suggestion: ReturnType<typeof whoOwes>;
  onSave: (p: Payback) => void;
  people: Person[];
  year: number;
  propertyId: string;
}) {
  const [from, setFrom] = useState(suggestion.debtor?.id ?? people[1]?.id ?? people[0].id);
  const [to, setTo] = useState(suggestion.creditor?.id ?? people.find((p) => p.id !== from)?.id ?? people[0].id);
  const [amount, setAmount] = useState<number | null>(suggestion.cents || null);
  const [date, setDate] = useState(yearOf(today()) === year ? today() : `${year}-12-31`);
  const [note, setNote] = useState('');
  return (
    <>
      <Field label="Who paid">
        <Segmented options={people.map((p) => ({ value: p.id, label: p.name }))} value={from} onChange={(v) => { setFrom(v); if (v === to) setTo(people.find((p) => p.id !== v)!.id); }} />
      </Field>
      {people.length > 2 && (
        <Field label="Paid to">
          <Segmented options={people.filter((p) => p.id !== from).map((p) => ({ value: p.id, label: p.name }))} value={to} onChange={setTo} />
        </Field>
      )}
      <Field label="Amount" hint={suggestion.cents ? `${suggestion.text} ${money(suggestion.cents)} right now` : undefined}><MoneyInput big value={amount} onChange={setAmount} /></Field>
      <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Venmo" /></Field>
      <button className="btn block" disabled={!amount || amount <= 0 || !date} onClick={() => onSave({ id: uid(), property_id: propertyId, paid_on: date, from_person: from, to_person: to, amount_cents: amount!, note: note.trim() })}>
        Save payback
      </button>
    </>
  );
}
