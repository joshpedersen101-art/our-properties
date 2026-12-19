import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Empty, M, MonthChips, Page } from '../components/ui';
import { useProperty } from '../hooks/useStore';
import { niceDate } from '../lib/dates';
import { money, sum } from '../lib/money';

/** Expense log: one entry per purchase. Search, filter, tap to edit. */
export function ExpensesPage() {
  const { data, y } = useProperty();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const month = Number(params.get('month') ?? 0);
  const person = params.get('person') ?? '';
  const category = params.get('category') ?? '';
  const missingOnly = params.get('show') === 'missing';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return y.expenses.filter((x) => {
      if (missingOnly && x.complete) return false;
      if (month && x.month !== month) return false;
      if (person && x.e.paid_by !== person) return false;
      if (category && x.e.category_id !== category) return false;
      if (needle) {
        const hay = [x.e.description, x.e.store, x.e.notes, x.category?.name, x.area?.label, money(x.e.amount_cents)].join(' ').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [y.expenses, q, month, person, category, missingOnly]);

  const nameOf = (id: string | null) => data.people.find((p) => p.id === id)?.name ?? '';
  const total = sum(list.map((x) => x.e.amount_cents));

  return (
    <Page title="Expense log" intro="One entry per purchase. Tap + to add one; month, tax line and rental share fill in from Setup.">
      <div className="search">
        <input type="search" placeholder="Search what, store, notes…" value={q} onChange={(e) => set('q', e.target.value)} aria-label="Search expenses" />
      </div>
      <MonthChips value={month} onChange={(m) => set('month', m ? String(m) : '')} allowAll />
      <div className="chips scroll">
        <button className={`chip ${missingOnly ? 'on warn' : ''}`} onClick={() => set('show', missingOnly ? '' : 'missing')}>
          ⚠️ Needs info ({y.toFinish.length})
        </button>
        {y.people.map((p) => (
          <button key={p.id} className={`chip ${person === p.id ? 'on' : ''}`} onClick={() => set('person', person === p.id ? '' : p.id)}>{p.name}</button>
        ))}
        <select className="chip-select" value={category} onChange={(e) => set('category', e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {[...data.categories].sort((a, b) => a.sort - b.sort).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <p className="muted small">{list.length} {list.length === 1 ? 'entry' : 'entries'} · <b><M c={total} /></b></p>
      {!list.length ? (
        <Empty icon="🧾">{y.expenses.length ? 'Nothing matches these filters.' : 'No expenses yet. Tap the big + to add the first one.'}</Empty>
      ) : (
        <div className="list">
          {list.map((x) => (
            <Link key={x.e.id} to={`/expenses/${x.e.id}`} className={`list-row expense ${x.complete ? '' : 'incomplete'}`}>
              <span className="grow">
                <b>{x.e.description || <span className="muted">(no description)</span>}</b>
                <span className="muted small block">
                  {[niceDate(x.e.spent_on) || 'No date', nameOf(x.e.paid_by), x.category?.name, x.e.store].filter(Boolean).join(' · ')}
                </span>
                {!x.complete && <span className="small warn-text block">Needs {x.missing.join(', ')}</span>}
              </span>
              <span className="amount">
                <M c={x.e.amount_cents} />
                {x.e.receipt_path && <span className="muted small block" aria-label="Has receipt">📎</span>}
              </span>
            </Link>
          ))}
        </div>
      )}
      <Link to="/expenses/new" className="fab" aria-label="Add an expense">＋</Link>
    </Page>
  );
}
