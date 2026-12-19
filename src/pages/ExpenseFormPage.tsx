import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, DeleteButton, Field, M, MoneyInput, Page, Segmented, Sheet } from '../components/ui';
import { StoredImage } from '../components/StoredImage';
import { useProperty } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';
import type { Expense } from '../types';
import { expenseView, openStatuses } from '../lib/calc';
import { MONTHS, today, yearOf } from '../lib/dates';
import { money, pct } from '../lib/money';
import { compressImage } from '../lib/image';
import { removeFile, uploadFile } from '../lib/db';
import { readReceipt } from '../lib/receipt';
import type { ReceiptGuess } from '../lib/receipt';

const LAST = 'expense-last';

/** Add or edit one expense. The grey "filled in for you" box updates as you type. */
export function ExpenseFormPage() {
  const { id } = useParams();
  const { data, y, year, save, remove, me } = useProperty();
  const toast = useToast();
  const nav = useNavigate();
  const existing = data.expenses.find((e) => e.id === id);
  const last = JSON.parse(localStorage.getItem(LAST) ?? '{}') as { paid_by?: string; area_id?: string };
  const defaultArea = data.lists.find((l) => l.kind === 'expense_area' && l.rule === 'shared')?.id ?? null;
  const blank = (): Expense => ({
    id: crypto.randomUUID(), property_id: data.property.id, spent_on: yearOf(today()) === year ? today() : `${year}-01-01`, description: '',
    paid_by: me?.id ?? last.paid_by ?? data.people[0]?.id ?? null, category_id: null, amount_cents: null,
    area_id: data.lists.some((l) => l.id === last.area_id) ? last.area_id! : defaultArea, store: '', notes: '', receipt_path: null, project_id: null,
  });
  const [e, setE] = useState<Expense>(() => existing ?? blank());
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<{ progress: number; status: string; guess?: ReceiptGuess; error?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Expense>) => setE((x) => ({ ...x, ...patch }));

  const view = useMemo(() => expenseView(data, e), [data, e]);
  const cats = [...data.categories].sort((a, b) => a.sort - b.sort);
  const areas = data.lists.filter((l) => l.kind === 'expense_area').sort((a, b) => a.sort - b.sort);
  const open = openStatuses(data);
  const projects = data.projects.filter((p) => open.has(p.status) || p.id === e.project_id).sort((a, b) => a.title.localeCompare(b.title));
  const cat = cats.find((c) => c.id === e.category_id);
  const wrongYear = e.spent_on && yearOf(e.spent_on) !== year;

  const attach = async (file: File | undefined) => {
    if (!file) return null;
    const small = await compressImage(file);
    setPhoto(small);
    setRemovePhoto(false);
    setPhotoPreview(URL.createObjectURL(small));
    return small;
  };

  const startScan = async (file: File | undefined) => {
    const small = await attach(file);
    if (!small) return;
    setScan({ progress: 0, status: 'Starting' });
    try {
      const guess = await readReceipt(small, (p, status) => setScan((s) => (s ? { ...s, progress: p, status } : s)));
      setScan({ progress: 1, status: 'Done', guess });
    } catch (err) {
      setScan({ progress: 0, status: '', error: `Couldn't read it (${(err as Error).message}). The photo is still attached; type the details in.` });
    }
  };

  const submit = async (another: boolean) => {
    setBusy(true);
    try {
      let receipt_path = removePhoto ? null : e.receipt_path;
      if (photo) receipt_path = await uploadFile('receipts', data.property.id, photo);
      if ((photo || removePhoto) && existing?.receipt_path) removeFile('receipts', existing.receipt_path);
      const row: Expense = { ...e, description: e.description.trim(), store: e.store.trim(), receipt_path, updated_at: new Date().toISOString() };
      const ok = await save('expenses', row);
      if (!ok) return;
      localStorage.setItem(LAST, JSON.stringify({ paid_by: row.paid_by, area_id: row.area_id }));
      const v = expenseView(data, row);
      toast.show(v.complete ? `Saved ${money(row.amount_cents)}` : `Saved. Still needs ${v.missing.join(', ')}.`);
      if (another) {
        setE({ ...blank(), paid_by: row.paid_by, area_id: row.area_id, spent_on: row.spent_on });
        setPhoto(null);
        setPhotoPreview(null);
        window.scrollTo(0, 0);
      } else nav(-1);
    } catch (err) {
      toast.show((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={existing ? 'Edit expense' : 'Add an expense'} intro="Fill in the first five; the rest is optional. Month, tax line and rental share fill in from Setup." back>
      <div className="scan-row">
        <button type="button" className="btn secondary grow" onClick={() => scanRef.current?.click()}>📷 Scan a receipt</button>
        <input ref={scanRef} type="file" accept="image/*" capture="environment" hidden onChange={(ev) => { startScan(ev.target.files?.[0]); ev.target.value = ''; }} />
      </div>

      <Card>
        <Field label="Amount"><MoneyInput big value={e.amount_cents} onChange={(c) => set({ amount_cents: c })} autoFocus={!existing} /></Field>
        <Field label="What was it?"><input value={e.description} onChange={(ev) => set({ description: ev.target.value })} placeholder="Sprinkler heads (2)" enterKeyHint="next" /></Field>
        <Field label="Date" hint={wrongYear ? `This date is in ${yearOf(e.spent_on)}, so it will show under that year.` : undefined}>
          <input type="date" value={e.spent_on ?? ''} onChange={(ev) => set({ spent_on: ev.target.value || null })} />
        </Field>
        <Field label="Paid by">
          <Segmented options={y.people.map((p) => ({ value: p.id as string | null, label: p.name }))} value={e.paid_by} onChange={(v) => set({ paid_by: v })} />
        </Field>
        <div className="field">
          <span className="field-label">Category</span>
          <div className="cat-grid">
            {cats.map((c) => (
              <button type="button" key={c.id} className={`cat ${e.category_id === c.id ? 'on' : ''}`} onClick={() => set({ category_id: c.id })}>{c.name}</button>
            ))}
          </div>
          {cat?.description && <span className="hint">{cat.description}</span>}
        </div>
      </Card>

      <Card title="Optional">
        <Field label="Area" hint="Decides how much counts for the rental: whole house = rental share, tenant area = all, our space = none.">
          <Segmented small options={areas.map((a) => ({ value: a.id as string | null, label: a.label }))} value={e.area_id} onChange={(v) => set({ area_id: v })} />
        </Field>
        <Field label="Store"><input value={e.store} onChange={(ev) => set({ store: ev.target.value })} placeholder="Home Depot" list="stores" /></Field>
        <datalist id="stores">{[...new Set(data.expenses.map((x) => x.store).filter(Boolean))].slice(0, 50).map((s) => <option key={s} value={s} />)}</datalist>
        <Field label="Receipt note or link"><textarea rows={2} value={e.notes} onChange={(ev) => set({ notes: ev.target.value })} placeholder="Receipt in email" /></Field>
        {projects.length > 0 && (
          <Field label="Part of a project?">
            <select value={e.project_id ?? ''} onChange={(ev) => set({ project_id: ev.target.value || null })}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
        )}
        <div className="field">
          <span className="field-label">Receipt photo</span>
          {photoPreview ? <img src={photoPreview} className="receipt-img" alt="Receipt" /> : e.receipt_path && !removePhoto ? <StoredImage bucket="receipts" path={e.receipt_path} className="receipt-img" alt="Receipt" /> : null}
          <div className="row gap wrap">
            <button type="button" className="btn secondary small" onClick={() => fileRef.current?.click()}>{photoPreview || (e.receipt_path && !removePhoto) ? 'Replace photo' : '📎 Add a photo'}</button>
            {(photoPreview || (e.receipt_path && !removePhoto)) && (
              <button type="button" className="btn secondary small" onClick={() => { setPhoto(null); setPhotoPreview(null); setRemovePhoto(true); }}>Remove photo</button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(ev) => { attach(ev.target.files?.[0]); ev.target.value = ''; }} />
        </div>
      </Card>

      <Card title="Filled in for you" className="auto-box">
        <dl className="kv">
          <dt>Month</dt><dd>{view.month ? MONTHS[view.month - 1] : '—'}</dd>
          <dt>Tax treatment</dt><dd>{view.treatment ?? '—'}</dd>
          <dt>Tax line</dt><dd>{view.taxLine ?? '—'}</dd>
          <dt>Rental share</dt><dd>{view.share == null ? '—' : pct(view.share, 0)}</dd>
          <dt>Rental part</dt><dd>{view.share == null ? '—' : <M c={view.rentalPart} />}</dd>
          <dt>Toward the goal</dt><dd>{view.complete ? <M c={view.towardGoal} /> : '—'}</dd>
          <dt>Row check</dt><dd className={view.complete ? 'good-text' : 'warn-text'}>{view.complete ? 'OK' : `Needs ${view.missing.join(', ')}`}</dd>
        </dl>
      </Card>

      <div className="form-actions">
        <button className="btn block" disabled={busy} onClick={() => submit(false)}>{busy ? 'Saving…' : 'Save'}</button>
        {!existing && <button className="btn secondary block" disabled={busy} onClick={() => submit(true)}>Save and add another</button>}
        {existing && <DeleteButton onDelete={async () => { if (await remove('expenses', existing.id)) { if (existing.receipt_path) removeFile('receipts', existing.receipt_path); toast.show('Deleted'); nav(-1); } }} />}
      </div>

      <Sheet open={!!scan} onClose={() => setScan(null)} title="Reading the receipt">
        {scan && !scan.guess && !scan.error && (
          <>
            <p className="muted">This runs on your phone and is free. The first time takes a little longer.</p>
            <div className="bar big"><div className="bar-fill" style={{ width: `${Math.round(scan.progress * 100)}%` }} /></div>
            <p className="small muted">{scan.status}</p>
          </>
        )}
        {scan?.error && <p className="error">{scan.error}</p>}
        {scan?.guess && <ScanReview guess={scan.guess} onUse={(g) => { set({ amount_cents: g.amountCents ?? e.amount_cents, store: g.store || e.store, spent_on: g.date ?? e.spent_on }); setScan(null); toast.show('Filled in. Check it before saving.'); }} />}
      </Sheet>
    </Page>
  );
}

/** Lets you check and fix what was read before it goes into the form. */
function ScanReview({ guess, onUse }: { guess: ReceiptGuess; onUse: (g: ReceiptGuess) => void }) {
  const [g, setG] = useState(guess);
  const [showText, setShowText] = useState(false);
  return (
    <>
      <p className="muted">Here's what it read. Fix anything that's off.</p>
      <Field label="Amount"><MoneyInput value={g.amountCents} onChange={(c) => setG({ ...g, amountCents: c })} /></Field>
      <Field label="Store"><input value={g.store} onChange={(ev) => setG({ ...g, store: ev.target.value })} /></Field>
      <Field label="Date"><input type="date" value={g.date ?? ''} onChange={(ev) => setG({ ...g, date: ev.target.value || null })} /></Field>
      <button className="btn block" onClick={() => onUse(g)}>Use these</button>
      <button className="link-btn" onClick={() => setShowText(!showText)}>{showText ? 'Hide' : 'Show'} the text it read</button>
      {showText && <pre className="ocr-text">{g.text}</pre>}
    </>
  );
}
