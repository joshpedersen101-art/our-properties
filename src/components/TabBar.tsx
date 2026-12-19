import { NavLink, useNavigate } from 'react-router-dom';

/** Bottom tabs. The big + in the middle adds an expense, the thing we do most. */
export function TabBar() {
  const nav = useNavigate();
  const tab = (to: string, icon: string, label: string) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>
      <span className="tab-icon" aria-hidden>{icon}</span>
      <span className="tab-label">{label}</span>
    </NavLink>
  );
  return (
    <nav className="tabbar" aria-label="Main">
      {tab('/', '📊', 'Home')}
      {tab('/expenses', '🧾', 'Expenses')}
      <button className="tab add" aria-label="Add an expense" onClick={() => nav('/expenses/new')}>
        <span className="add-circle" aria-hidden>＋</span>
      </button>
      {tab('/rent', '💵', 'Rent & bills')}
      {tab('/more', '☰', 'More')}
    </nav>
  );
}
