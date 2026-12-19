import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field, Page } from '../components/ui';
import { rpc } from '../lib/db';
import { joinProperty } from '../lib/newProperty';
import { useStore } from '../hooks/useStore';
import { useToast } from '../hooks/useToast';

interface PreviewRow { property_id: string; nickname: string; person_id: string | null; person_name: string | null; taken: boolean }

/** Join a co-owner's property with the 8-letter code they sent you. */
export function JoinPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('code') ?? '');
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { refreshProperties, setPropertyId, properties } = useStore();
  const toast = useToast();
  const nav = useNavigate();

  const look = async (c = code) => {
    setError(null);
    setPreview(null);
    if (c.trim().length < 6) return;
    setBusy(true);
    try {
      const rows = await rpc<PreviewRow[]>('preview_invite', { code: c });
      if (!rows.length) throw new Error('Invite code not found. Check for typos (0 vs O).');
      setPreview(rows);
      const free = rows.filter((r) => r.person_id && !r.taken);
      setPerson(free.length === 1 ? free[0].person_id : null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (params.get('code')) look(params.get('code')!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const join = async () => {
    setBusy(true);
    try {
      const pid = await joinProperty(code, person);
      await refreshProperties();
      setPropertyId(pid);
      toast.show(`You joined ${preview?.[0]?.nickname ?? 'the property'}`);
      nav('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Join a property" intro="Type the invite code your co-owner sent you. You'll both see and edit everything for that home." back={properties.length ? true : '/'}>
      <div className="card">
        <Field label="Invite code">
          <input value={code} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="ABCD1234"
            onChange={(e) => setCode(e.target.value.toUpperCase())} onBlur={() => look()} className="code-input" />
        </Field>
        {!preview && <button className="btn block" disabled={busy || code.trim().length < 6} onClick={() => look()}>{busy ? 'Looking…' : 'Find it'}</button>}
        {preview && (
          <>
            <p>Joining <b>{preview[0].nickname}</b>. Which owner are you?</p>
            <div className="list">
              {preview.filter((r) => r.person_id).map((r) => (
                <button key={r.person_id} disabled={r.taken} className={`list-row ${person === r.person_id ? 'on' : ''}`} onClick={() => setPerson(r.person_id)}>
                  <span className="grow"><b>{r.person_name}</b>{r.taken && <span className="muted small block">Already has an account</span>}</span>
                  {person === r.person_id && <span aria-hidden>✓</span>}
                </button>
              ))}
            </div>
            <button className="btn block" disabled={busy || !person} onClick={join}>{busy ? 'Joining…' : 'Join'}</button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </Page>
  );
}
