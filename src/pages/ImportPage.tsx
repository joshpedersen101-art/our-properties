import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Page, Segmented, Toggle } from '../components/ui';
import { readXlsx } from '../lib/xlsx';
import type { Workbook } from '../lib/xlsx';
import { importPersonal, importSheet } from '../lib/importSheet';
import type { ImportBundle } from '../lib/importSheet';
import { writeProperty } from '../lib/newProperty';
import { insert } from '../lib/db';
import { useStore } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';

import { CHECKS_KEY } from '../lib/importSheet';

/** One-time import of the Google Sheet. Reads the .xlsx on this phone; the sheet itself is never changed. */
export function ImportPage() {
  const { userId, properties, refreshProperties, setPropertyId, setYear } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [wb, setWb] = useState<Workbook | null>(null);
  const [bundle, setBundle] = useState<ImportBundle | null>(null);
  const [me, setMe] = useState<string>('');
  const [withPersonal, setWithPersonal] = useState(true);
  const [step, setStep] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    setError(null);
    setBundle(null);
    if (!file) return;
    try {
      const book = readXlsx(new Uint8Array(await file.arrayBuffer()));
      const b = importSheet(book, userId);
      setWb(book);
      setBundle(b);
      setMe(b.personNames[0] ?? '');
    } catch (e) {
      setError(`Couldn't read that file. ${(e as Error).message}`);
    }
  };

  const run = async () => {
    if (!bundle || !wb) return;
    setBusy(true);
    setError(null);
    try {
      const d = bundle.data;
      d.people.forEach((p) => (p.user_id = p.name === me ? userId : null));
      await writeProperty(d, setStep);
      if (withPersonal && me) {
        setStep('Your personal figures');
        const personal = importPersonal(wb, me, bundle.personNames);
        if (personal.lines.length) await insert('personal_lines', personal.lines);
        if (personal.accounts.length) await insert('investing_accounts', personal.accounts);
      }
      localStorage.setItem(CHECKS_KEY(d.property.id), JSON.stringify({ year: bundle.year, checks: bundle.checks }));
      await refreshProperties();
      setPropertyId(d.property.id);
      setYear(bundle.year);
      toast.show('Imported. Here is the check against the sheet.');
      nav('/check');
    } catch (e) {
      setError(`Import stopped at "${step}": ${(e as Error).message}. Nothing was changed in your sheet. If a half-imported property shows up, delete it in Setup and try again.`);
    } finally {
      setBusy(false);
    }
  };

  const already = bundle && properties.some((p) => p.nickname === bundle.data.property.nickname);

  return (
    <Page title="Bring in the sheet" intro="A one-time import of your Google Sheet. It is read on this phone and never changed." back={properties.length ? true : '/'}>
      <Card title="1. Download the sheet as Excel">
        <ol className="steps">
          <li><b>iPhone:</b> open the sheet in the Google Sheets app → <b>⋯</b> → <b>Share &amp; export</b> → <b>Save as</b> → <b>Excel (.xlsx)</b> → then save it to <b>Files</b>.</li>
          <li><b>Computer:</b> <b>File</b> → <b>Download</b> → <b>Microsoft Excel (.xlsx)</b>.</li>
        </ol>
      </Card>
      <Card title="2. Pick the file">
        <label className="btn block file-btn">
          📄 Choose the .xlsx file
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => pick(e.target.files?.[0])} hidden />
        </label>
        {error && <p className="error">{error}</p>}
      </Card>
      {bundle && (
        <>
          <Card title={`3. Check what was found: ${bundle.data.property.nickname}, ${bundle.year}`}>
            <ul className="found">
              {bundle.summary.map((s) => <li key={s.label}><span>{s.label}</span><b>{s.count}</b></li>)}
            </ul>
            {already && <p className="warn-box">You already have a property called “{bundle.data.property.nickname}”. Importing again makes a second copy.</p>}
          </Card>
          <Card title="4. Which one are you?">
            <Segmented options={bundle.personNames.map((n) => ({ value: n, label: n }))} value={me} onChange={setMe} />
            <Toggle checked={withPersonal} onChange={setWithPersonal} label={<>Also bring in <b>my own</b> Personal Taxes &amp; Investing figures (private to me)</>} />
            <p className="muted small">The other owner brings in their own figures after joining, from their Personal page, so they stay private.</p>
          </Card>
          <button className="btn block" disabled={busy || !me} onClick={run}>{busy ? `Importing: ${step}…` : 'Import'}</button>
        </>
      )}
    </Page>
  );
}
