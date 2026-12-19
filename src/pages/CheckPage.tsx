import { Link } from 'react-router-dom';
import { Page } from '../components/ui';
import { useProperty } from '../hooks/useStore';
import { computeCheck } from '../lib/importSheet';
import type { SheetCheck } from '../lib/importSheet';
import { money } from '../lib/money';
import { CHECKS_KEY } from '../lib/importSheet';

/** After the import: the app's totals next to the sheet's own, so you can see they match. */
export function CheckPage() {
  const { data } = useProperty();
  const saved = localStorage.getItem(CHECKS_KEY(data.property.id));
  if (!saved) {
    return (
      <Page title="Check against the sheet" intro="Compares the app's totals with the sheet's own." back>
        <div className="card">This phone has no import to compare. The check is saved on the phone that did the import. <Link to="/import">Import</Link></div>
      </Page>
    );
  }
  const { year, checks } = JSON.parse(saved) as { year: number; checks: SheetCheck[] };
  const rows = checks.map((c) => ({ ...c, app: computeCheck(c.key, data, year) }));
  const bad = rows.filter((r) => r.app !== r.sheet);
  const fmt = (r: SheetCheck, v: number | null) => (v == null ? '—' : r.isCount ? String(v) : money(v));
  return (
    <Page title="Check against the sheet" intro={`The app's ${year} totals next to the sheet's own numbers, line by line.`} back>
      <div className={`card ${bad.length ? 'warn-box' : 'ok-box'}`}>
        {bad.length ? `${bad.length} of ${rows.length} lines differ. Any change you've made since importing shows up here too.` : `All ${rows.length} lines match the sheet to the cent. ✅`}
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>What</th><th className="num">Sheet</th><th className="num">App</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.app === r.sheet ? '' : 'diff'}>
                <td>{r.label}</td>
                <td className="num">{fmt(r, r.sheet)}</td>
                <td className="num">{fmt(r, r.app)}</td>
                <td>{r.app === r.sheet ? '✓' : '✗'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Settle Up balances read “positive = {data.people[0]?.name ?? 'the first owner'} is owed”, like the sheet.</p>
      <Link className="btn block" to="/">Go to the dashboard</Link>
    </Page>
  );
}
