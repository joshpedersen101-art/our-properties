import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Page, Segmented } from '../components/ui';
import { InstallPrompt } from '../components/InstallPrompt';
import { SCREENS } from '../lib/screens';
import { supabase } from '../lib/supabase';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../hooks/useTheme';
import { isStandalone } from '../lib/install';

/** Every screen in one list, plus app settings. */
export function MorePage() {
  const { session } = useStore();
  const { theme, setTheme } = useTheme();
  const [install, setInstall] = useState(false);
  const groups = [...new Set(SCREENS.map((s) => s.group))];
  return (
    <Page title="Everything" intro="Every screen, with what it's for. Your data syncs to both phones as you go.">
      {groups.map((g) => (
        <Card key={g} title={g}>
          <div className="list">
            {SCREENS.filter((s) => s.group === g).map((s) => (
              <Link key={s.path} to={s.path} className="list-row">
                <span className="list-icon" aria-hidden>{s.icon}</span>
                <span className="grow"><b>{s.title}</b><span className="muted small block">{s.line}</span></span>
                <span aria-hidden>›</span>
              </Link>
            ))}
          </div>
        </Card>
      ))}
      <Card title="App">
        <div className="field">
          <span className="field-label">Look</span>
          <Segmented options={[{ value: 'system', label: 'Match phone' }, { value: 'light', label: '☀️ Light' }, { value: 'dark', label: '🌙 Dark' }]} value={theme} onChange={setTheme} />
        </div>
        {!isStandalone() && <button className="btn secondary block" onClick={() => setInstall(true)}>📲 Add to Home Screen</button>}
        <div className="list mt">
          <Link to="/import" className="list-row"><span className="list-icon">📥</span><span className="grow"><b>Bring in the sheet</b><span className="muted small block">One-time import from the Google Sheet</span></span></Link>
          <Link to="/check" className="list-row"><span className="list-icon">✅</span><span className="grow"><b>Check against the sheet</b><span className="muted small block">App totals next to the sheet's</span></span></Link>
          <Link to="/setup" className="list-row"><span className="list-icon">🔑</span><span className="grow"><b>Invite your co-owner</b><span className="muted small block">Setup → Owners → Send invite</span></span></Link>
        </div>
        <p className="muted small">Signed in as {session?.user.email} · version {__APP_VERSION__}</p>
        <button className="btn secondary block" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </Card>
      <InstallPrompt open={install} onClose={() => setInstall(false)} />
    </Page>
  );
}
