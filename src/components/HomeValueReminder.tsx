import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../hooks/useStore';
import { monthKey, niceMonth, thisMonth, thisYear } from '../lib/dates';

/** Redfin has no free API, so once a month we ask you to type its estimate in. */
export function HomeValueReminder() {
  const { data } = useStore();
  const nowKey = monthKey(thisYear(), thisMonth());
  const dismissKey = `hv-reminder:${data?.property.id}:${nowKey}`;
  const [hidden, setHidden] = useState(() => !!localStorage.getItem(dismissKey));
  if (!data || hidden || !data.property.purchase_price_cents) return null;
  const latest = data.homeValues.filter((h) => h.redfin_cents != null).map((h) => h.month).sort().pop();
  if (latest && latest >= nowKey) return null;
  return (
    <div className="alert info">
      <Link to="/stats#value" className="grow">🏷️ Time to update the home value. {latest ? `Last Redfin estimate: ${niceMonth(latest)}.` : 'No Redfin estimate yet.'} <span aria-hidden>›</span></Link>
      <button className="icon-btn small" aria-label="Remind me later" onClick={() => { localStorage.setItem(dismissKey, '1'); setHidden(true); }}>✕</button>
    </div>
  );
}
