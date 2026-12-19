import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, DeleteButton, EditMoney, EditText, Field, M, MoneyInput, MonthChips, Page, Segmented, Sheet, Toggle, uid } from '../components/ui';
import { useProperty } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';
import type { Bill, BillMonth, RentChange, RentMonth, Room } from '../types';
import type { BillLine, RoomMonth } from '../lib/calc';
import { expectedRent } from '../lib/calc';
import { MONTHS, MONTHS_LONG, monthKey, niceDate, thisMonth, thisYear, today } from '../lib/dates';
import { money, pct, sum } from '../lib/money';

type Tab = 'rent' | 'bills' | 'year';

const STATUS: Record<RoomMonth['status'], string> = { expected: 'Not in yet', paid: 'Paid in full', partly: 'Partly paid', skipped: 'Skipped', extra: 'Paid extra' };

/** Rent & bills: type rent received and bills paid each month. Expected amounts fill the gaps until you do. */
export function RentPage() {
  const { data, y, year, saveMany } = useProperty();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'rent';
  const [m, setM] = useState(year === thisYear() ? thisMonth() : year < thisYear() ? 12 : 1);
  const [roomSheet, setRoomSheet] = useState<RoomMonth | null>(null);
  const [billSheet, setBillSheet] = useState<BillLine | null>(null);
  const [editing, setEditing] = useState(false);
  const mv = y.months[m - 1];
  const ownerName = (id: string | null) => data.people.find((p) => p.id === id)?.name;

  const markAllRent = async () => {
    const rows: RentMonth[] = mv.rooms.filter((r) => r.received == null && r.expected > 0).map((r) => ({
      id: r.rm?.id ?? uid(), property_id: data.property.id, room_id: r.room.id, month: mv.key, received_cents: r.expected,
      received_on: today(), late: false, note: r.rm?.note ?? '',
    }));
    if (await saveMany('rentMonths', rows)) toast.show(`Marked ${rows.length} rooms paid in full`);
  };

  const marks = Object.fromEntries(y.months.map((x) => [x.m, x.basedOn === 'Actual' ? 'good' : x.basedOn === 'Partly actual' ? 'warn' : '']));

  return (
    <Page title="Rent & bills" intro="Type rent received and bills paid each month. Expected amounts fill the gaps until you do.">
      <Segmented options={[{ value: 'rent', label: 'Rent' }, { value: 'bills', label: 'Bills' }, { value: 'year', label: 'Whole year' }]} value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })} />
      {tab !== 'year' && <MonthChips value={m} onChange={setM} marks={marks} />}

      {tab !== 'year' && (
        <div className="stats three">
          <div className="stat"><span className="stat-label">Rent</span><span className="stat-value"><M c={mv.rentUsed} whole /></span></div>
          <div className="stat"><span className="stat-label">Bills</span><span className="stat-value"><M c={mv.billsUsed} whole /></span></div>
          <div className={`stat ${mv.leftover < 0 ? 'bad' : 'good'}`}><span className="stat-label">{mv.leftover < 0 ? 'Short' : 'Left over'}</span><span className="stat-value"><M c={mv.leftover} whole /></span></div>
        </div>
      )}

      {tab === 'rent' && (
        <Card title={`Rent for ${MONTHS_LONG[m - 1]}`} action={mv.rooms.some((r) => r.received == null && r.expected > 0) && <button className="btn small" onClick={markAllRent}>All paid in full</button>}>
          <div className="list">
            {mv.rooms.map((r) => (
              <button key={r.room.id} className="list-row" onClick={() => setRoomSheet(r)}>
                <span className="grow">
                  <b>{r.room.name}</b>{(r.tenant || ownerName(r.room.owner_person_id)) && <span className="muted">: {r.tenant || ownerName(r.room.owner_person_id)}</span>}
                  <span className="small block">
                    {r.expected === 0 && r.received == null ? <span className="muted">No rent expected{r.room.owner_person_id ? ' (an owner lives here)' : ''}</span> : (
                      <>
                        <span className={`pill ${r.status}`}>{STATUS[r.status]}</span>
                        {r.late && <span className="pill late">Late</span>}
                        {r.rm?.received_on && <span className="muted"> {niceDate(r.rm.received_on)}</span>}
                      </>
                    )}
                  </span>
                </span>
                <span className="amount">
                  {r.received != null ? <M c={r.received} /> : <span className="muted"><M c={r.expected} tone={false} /></span>}
                  {r.received != null && r.received !== r.expected && <span className="muted small block">of {money(r.expected)}</span>}
                </span>
              </button>
            ))}
          </div>
          <p className="muted small">Grey amounts are expected and count until you type what came in. Enter $0 if a tenant skipped a month.</p>
        </Card>
      )}

      {tab === 'bills' && (
        <Card title={`Bills for ${MONTHS_LONG[m - 1]}`}>
          <div className="list">
            {mv.bills.map((b) => (
              <button key={b.bill.id} className="list-row" onClick={() => setBillSheet(b)}>
                <span className="grow">
                  <b>{b.bill.name}</b>
                  <span className="small block">{b.paid != null ? <span className="pill paid">Paid{b.bm?.paid_on ? ` ${niceDate(b.bm.paid_on)}` : ''}</span> : <span className="muted">Expected</span>}</span>
                </span>
                <span className="amount">{b.paid != null ? <M c={b.paid} /> : <span className="muted"><M c={b.expected} tone={false} /></span>}</span>
              </button>
            ))}
          </div>
          <p className="muted small">Utilities often arrive a month late. Type each bill in the month you paid it.</p>
        </Card>
      )}

      {tab === 'year' && <YearGrid />}

      {tab !== 'year' && (
        <Card>
          <div className="row between"><span>Rooms rented</span><b>{mv.roomsRented} of {data.property.bedrooms} bedrooms</b></div>
          <div className="row between"><span>Rental share of the house</span><b>{pct(mv.share, 0)}</b></div>
          <div className="row between"><span>Based on</span><b>{mv.basedOn}</b></div>
          {y.people.map((p) => <div className="row between" key={p.id}><span>{p.name}'s part</span><b><M c={mv.parts[p.id]} /></b></div>)}
        </Card>
      )}

      <button className="btn secondary block" onClick={() => setEditing(true)}>✏️ Edit rooms and bills</button>

      <Sheet open={!!roomSheet} onClose={() => setRoomSheet(null)} title={roomSheet ? `${roomSheet.room.name}, ${MONTHS[m - 1]}` : ''}>
        {roomSheet && <RentSheet r={roomSheet} monthKeyStr={mv.key} onDone={() => setRoomSheet(null)} />}
      </Sheet>
      <Sheet open={!!billSheet} onClose={() => setBillSheet(null)} title={billSheet ? `${billSheet.bill.name}, ${MONTHS[m - 1]}` : ''}>
        {billSheet && <BillSheet b={billSheet} monthKeyStr={mv.key} onDone={() => setBillSheet(null)} />}
      </Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Rooms and bills">
        <EditRoomsAndBills />
      </Sheet>
    </Page>
  );
}

function RentSheet({ r, monthKeyStr, onDone }: { r: RoomMonth; monthKeyStr: string; onDone: () => void }) {
  const { data, save, remove } = useProperty();
  const toast = useToast();
  const [amount, setAmount] = useState<number | null>(r.received ?? r.expected);
  const [date, setDate] = useState(r.rm?.received_on ?? today());
  const [late, setLate] = useState(r.rm?.late ?? false);
  const [note, setNote] = useState(r.rm?.note ?? '');
  const [newRent, setNewRent] = useState<number | null>(r.expected);
  const [tenant, setTenant] = useState(r.tenant);
  const base = (): RentMonth => ({ id: r.rm?.id ?? uid(), property_id: data.property.id, room_id: r.room.id, month: monthKeyStr, received_cents: null, received_on: null, late, note });
  const put = async (cents: number, msg: string) => {
    if (await save('rentMonths', { ...base(), received_cents: cents, received_on: date || null, late, note })) {
      toast.show(msg);
      onDone();
    }
  };
  const changeRent = async () => {
    const existing = data.rentChanges.find((c) => c.room_id === r.room.id && c.start_month === monthKeyStr);
    const row: RentChange = { id: existing?.id ?? uid(), property_id: data.property.id, room_id: r.room.id, start_month: monthKeyStr, amount_cents: newRent ?? 0, tenant: tenant.trim(), note: existing?.note ?? '' };
    if (await save('rentChanges', row)) {
      toast.show(`Rent is ${money(row.amount_cents)} from ${MONTHS[Number(monthKeyStr.slice(5, 7)) - 1]} on`);
      onDone();
    }
  };
  const history = data.rentChanges.filter((c) => c.room_id === r.room.id).sort((a, b) => a.start_month.localeCompare(b.start_month));
  return (
    <>
      <p className="muted">Expected: <b>{money(r.expected)}</b>{r.tenant && ` from ${r.tenant}`}</p>
      {r.expected > 0 && <button className="btn block" onClick={() => put(r.expected, 'Paid in full')}>✅ Paid in full ({money(r.expected)})</button>}
      <Field label="Amount received"><MoneyInput value={amount} onChange={setAmount} /></Field>
      <div className="grid2">
        <Field label="Date received"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="field"><span className="field-label">&nbsp;</span><Toggle checked={late} onChange={setLate} label="Came in late" /></div>
      </div>
      <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Paid by Venmo" /></Field>
      <div className="row gap wrap">
        <button className="btn grow" disabled={amount == null} onClick={() => put(amount ?? 0, amount != null && amount < r.expected ? 'Saved as partly paid' : 'Saved')}>Save</button>
        <button className="btn secondary" onClick={() => put(0, 'Marked as skipped')}>Skipped ($0)</button>
      </div>
      {r.rm && <button className="link-btn" onClick={async () => { if (await remove('rentMonths', r.rm!.id)) { toast.show('Cleared. Expected rent counts again.'); onDone(); } }}>Clear what was typed (use expected again)</button>}

      <hr />
      <h3>Rent change from this month on</h3>
      <p className="muted small">Later months follow, into next year too.</p>
      <div className="grid2">
        <Field label="New monthly rent"><MoneyInput value={newRent} onChange={setNewRent} /></Field>
        <Field label="Tenant"><input value={tenant} onChange={(e) => setTenant(e.target.value)} placeholder={r.room.owner_person_id ? 'New tenant' : ''} /></Field>
      </div>
      <button className="btn secondary block" onClick={changeRent}>Save rent change</button>
      {history.length > 0 && (
        <ul className="history">
          {history.map((c) => (
            <li key={c.id}>
              <span>{MONTHS[Number(c.start_month.slice(5, 7)) - 1]} {c.start_month.slice(0, 4)}: <b>{money(c.amount_cents)}</b>{c.tenant && ` (${c.tenant})`}{c.note && <span className="muted small block">{c.note}</span>}</span>
              {history.length > 1 && <button className="icon-btn small" aria-label="Delete this rent change" onClick={() => remove('rentChanges', c.id)}>✕</button>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function BillSheet({ b, monthKeyStr, onDone }: { b: BillLine; monthKeyStr: string; onDone: () => void }) {
  const { data, save, remove } = useProperty();
  const toast = useToast();
  const [amount, setAmount] = useState<number | null>(b.paid ?? b.expected);
  const [date, setDate] = useState(b.bm?.paid_on ?? today());
  const [expected, setExpected] = useState<number | null>(b.expected);
  const [note, setNote] = useState(b.bm?.note ?? '');
  const row = (patch: Partial<BillMonth>): BillMonth => ({
    id: b.bm?.id ?? uid(), property_id: data.property.id, bill_id: b.bill.id, month: monthKeyStr,
    expected_cents: b.bm?.expected_cents ?? null, paid_cents: b.bm?.paid_cents ?? null, paid_on: b.bm?.paid_on ?? null, note, ...patch,
  });
  const done = async (r: BillMonth, msg: string) => {
    if (await save('billMonths', r)) {
      toast.show(msg);
      onDone();
    }
  };
  return (
    <>
      <p className="muted">Expected: <b>{money(b.expected)}</b></p>
      <button className="btn block" onClick={() => done(row({ paid_cents: b.expected, paid_on: date || today() }), 'Paid as expected')}>✅ Paid as expected ({money(b.expected)})</button>
      <div className="grid2">
        <Field label="Amount paid"><MoneyInput value={amount} onChange={setAmount} /></Field>
        <Field label="Date paid"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <button className="btn block" disabled={amount == null} onClick={() => done(row({ paid_cents: amount, paid_on: date || null }), 'Saved')}>Save</button>
      {b.paid != null && <button className="link-btn" onClick={() => done(row({ paid_cents: null, paid_on: null }), 'Cleared')}>Clear what was typed</button>}
      <hr />
      <Field label="Expected for this month" hint={b.bill.kind === 'mortgage' ? 'Normally the full payment from Setup.' : 'Used until you type what you paid.'}>
        <MoneyInput value={expected} onChange={setExpected} />
      </Field>
      <button className="btn secondary block" onClick={() => done(row({ expected_cents: expected }), 'Expected amount saved')}>Save expected amount</button>
      {b.bm && b.bm.paid_cents == null && b.bm.expected_cents == null && <button className="link-btn" onClick={() => remove('billMonths', b.bm!.id)}>Remove this month's entry</button>}
    </>
  );
}

/** Whole year: the sheet's grid, months across. */
function YearGrid() {
  const { data, y, year, save } = useProperty();
  const [notes, setNotes] = useState(y.yr.notes);
  const cell = (c: number | null, typed: boolean) => <td className={`num ${typed ? '' : 'muted'}`}>{c == null ? '' : money(c, { whole: true })}</td>;
  return (
    <>
      <div className="table-wrap">
        <table className="table compact grid">
          <thead><tr><th /> {MONTHS.map((mo) => <th key={mo} className="num">{mo}</th>)}<th className="num">Year</th></tr></thead>
          <tbody>
            <tr className="section"><td colSpan={14}>Rent (grey = expected)</td></tr>
            {y.months[0].rooms.map((r, i) => (
              <tr key={r.room.id}>
                <td>{r.room.name}</td>
                {y.months.map((mv) => cell(mv.rooms[i].used, mv.rooms[i].received != null))}
                <td className="num"><b>{money(sum(y.months.map((mv) => mv.rooms[i].used)), { whole: true })}</b></td>
              </tr>
            ))}
            <tr className="total"><td>Rent</td>{y.months.map((mv) => <td key={mv.m} className="num">{money(mv.rentUsed, { whole: true })}</td>)}<td className="num">{money(y.totals.rentUsed, { whole: true })}</td></tr>
            <tr className="section"><td colSpan={14}>Bills (grey = expected)</td></tr>
            {y.months[0].bills.map((b, i) => (
              <tr key={b.bill.id}>
                <td>{b.bill.name}</td>
                {y.months.map((mv) => cell(mv.bills[i].used, mv.bills[i].paid != null))}
                <td className="num"><b>{money(sum(y.months.map((mv) => mv.bills[i].used)), { whole: true })}</b></td>
              </tr>
            ))}
            <tr className="total"><td>Bills</td>{y.months.map((mv) => <td key={mv.m} className="num">{money(mv.billsUsed, { whole: true })}</td>)}<td className="num">{money(y.totals.billsUsed, { whole: true })}</td></tr>
            <tr className="total"><td>Left over</td>{y.months.map((mv) => <td key={mv.m} className={`num ${mv.leftover < 0 ? 'neg' : ''}`}>{money(mv.leftover, { whole: true })}</td>)}<td className="num">{money(y.totals.leftover, { whole: true })}</td></tr>
            {y.people.map((p) => (
              <tr key={p.id}><td>{p.name}'s part</td>{y.months.map((mv) => <td key={mv.m} className="num">{money(mv.parts[p.id], { whole: true })}</td>)}<td className="num">{money(y.totals.parts[p.id], { whole: true })}</td></tr>
            ))}
            <tr><td>Rental share</td>{y.months.map((mv) => <td key={mv.m} className="num">{pct(mv.share, 0)}</td>)}<td className="num">{pct(y.avgShare, 0)}</td></tr>
            <tr><td>Based on</td>{y.months.map((mv) => <td key={mv.m} className="num small">{mv.basedOn === 'Expected' ? 'Exp.' : mv.basedOn === 'Actual' ? 'Actual' : 'Part'}</td>)}<td /></tr>
          </tbody>
        </table>
      </div>
      <Card title={`Notes for ${year}`}>
        <textarea rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== y.yr.notes && y.yr.id && save('years', { ...y.yr, notes })} />
        {!y.yr.id && <p className="muted small">Start {year} in Setup to keep notes for it.</p>}
        {data.years.filter((r) => r.year === year - 1 && r.notes).map((r) => (
          <details key={r.id}><summary>{year - 1} notes</summary><p className="pre">{r.notes}</p></details>
        ))}
      </Card>
    </>
  );
}

function EditRoomsAndBills() {
  const { data, y, year, save, remove } = useProperty();
  const toast = useToast();
  const rooms = [...data.rooms].sort((a, b) => a.sort - b.sort);
  const bills = [...data.bills].sort((a, b) => a.sort - b.sort);
  const addRoom = async () => {
    const room: Room = { id: uid(), property_id: data.property.id, name: `Room ${rooms.length + 1}`, owner_person_id: null, sort: rooms.length, active: true, notes: '' };
    await save('rooms', room);
    await save('rentChanges', { id: uid(), property_id: data.property.id, room_id: room.id, start_month: monthKey(year, 1), amount_cents: 0, tenant: '', note: '' });
  };
  const addBill = () => save('bills', { id: uid(), property_id: data.property.id, name: 'New bill', kind: 'utility', default_cents: 0, sort: bills.length, active: true, note: '' } as Bill);
  return (
    <>
      <h3>Rooms</h3>
      {rooms.map((r) => (
        <div key={r.id} className="edit-row">
          <EditText value={r.name} onSave={(v) => save('rooms', { ...r, name: v })} label="Room name" />
          <select value={r.owner_person_id ?? ''} onChange={(e) => save('rooms', { ...r, owner_person_id: e.target.value || null })} aria-label="Who lives here">
            <option value="">Rented out</option>
            {y.people.map((p) => <option key={p.id} value={p.id}>{p.name} lives here</option>)}
          </select>
          <span className="muted small">Starts at {money(expectedRent(data, r.id, monthKey(year, 1)).cents)}</span>
          <Toggle checked={r.active} onChange={(v) => save('rooms', { ...r, active: v })} label="Show" />
          <EditText multiline value={r.notes} placeholder="Notes" onSave={(v) => save('rooms', { ...r, notes: v })} />
          <DeleteButton small onDelete={() => remove('rooms', r.id)} />
        </div>
      ))}
      <button className="btn secondary block" onClick={addRoom}>➕ Add a room</button>
      <p className="muted small">To set a room's rent, open it on the Rent tab and use “Rent change from this month on”.</p>
      <h3>Bills</h3>
      {bills.map((b) => (
        <div key={b.id} className="edit-row">
          <EditText value={b.name} onSave={(v) => save('bills', { ...b, name: v })} label="Bill name" />
          <Segmented small options={[{ value: 'mortgage', label: 'Mortgage' }, { value: 'utility', label: 'Utility' }, { value: 'other', label: 'Other' }]} value={b.kind} onChange={(k) => save('bills', { ...b, kind: k })} />
          <Field label={b.kind === 'mortgage' ? 'Usual amount (blank = Setup full payment)' : 'Usual amount'}>
            <EditMoney value={b.default_cents || null} onSave={(c) => save('bills', { ...b, default_cents: c ?? 0 })} />
          </Field>
          <EditText multiline value={b.note} placeholder="Notes" onSave={(v) => save('bills', { ...b, note: v })} />
          <Toggle checked={b.active} onChange={(v) => save('bills', { ...b, active: v })} label="Show" />
          <DeleteButton small onDelete={async () => { if (await remove('bills', b.id)) toast.show('Bill deleted'); }} />
        </div>
      ))}
      <button className="btn secondary block" onClick={addBill}>➕ Add a bill</button>
    </>
  );
}
