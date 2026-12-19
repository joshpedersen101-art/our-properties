import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../hooks/useStore';
import { BackButton, Sheet } from './ui';

/** Top of every screen: back (on inner screens), the property switcher, and the year. */
export function TopBar({ back }: { back?: boolean | string }) {
  const { properties, propertyId, setPropertyId, data, year, setYear } = useStore();
  const [which, setWhich] = useState<'property' | 'year' | null>(null);
  const nav = useNavigate();
  const current = properties.find((p) => p.id === propertyId);
  const years = data ? [...data.years.map((y) => y.year)].sort((a, b) => b - a) : [];

  return (
    <header className="topbar">
      {back ? <BackButton to={typeof back === 'string' ? back : undefined} /> : <span className="icon-btn-spacer" />}
      <button className="switcher" onClick={() => setWhich('property')} aria-label="Switch property">
        <span className="switcher-icon" aria-hidden>🏠</span>
        <span className="switcher-name">{current?.nickname ?? 'Our Properties'}</span>
        <span aria-hidden className="caret">▾</span>
      </button>
      <button className="year-btn" onClick={() => setWhich('year')} aria-label="Switch year">
        {year} <span aria-hidden className="caret">▾</span>
      </button>

      <Sheet open={which === 'property'} onClose={() => setWhich(null)} title="Your properties">
        <div className="list">
          {properties.map((p) => (
            <button key={p.id} className={`list-row ${p.id === propertyId ? 'on' : ''}`} onClick={() => { setPropertyId(p.id); setWhich(null); }}>
              <span className="list-icon" aria-hidden>🏠</span>
              <span className="grow">
                <b>{p.nickname}</b>
                <span className="muted small block">{p.address}</span>
              </span>
              {p.id === propertyId && <span aria-hidden>✓</span>}
            </button>
          ))}
        </div>
        <button className="btn block" onClick={() => { setWhich(null); nav('/property/new'); }}>➕ Add a property</button>
        <button className="btn secondary block mt" onClick={() => { setWhich(null); nav('/join'); }}>🔑 Join one with an invite code</button>
      </Sheet>

      <Sheet open={which === 'year'} onClose={() => setWhich(null)} title="Which year?">
        <p className="muted small">Each year starts with last year's ending balances carried over.</p>
        <div className="list">
          {years.map((y) => (
            <button key={y} className={`list-row ${y === year ? 'on' : ''}`} onClick={() => { setYear(y); setWhich(null); }}>
              <span className="grow"><b>{y}</b></span>
              {y === year && <span aria-hidden>✓</span>}
            </button>
          ))}
        </div>
        {data && (
          <button className="btn secondary block" onClick={() => { setWhich(null); nav('/setup#years'); }}>
            Start {Math.max(...years, year) + 1} in Setup
          </button>
        )}
      </Sheet>
    </header>
  );
}
