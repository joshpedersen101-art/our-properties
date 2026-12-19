import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, Card, M, MonthChips, Page, Stat } from '../components/ui';
import { useProperty } from '../hooks/useStore';
import { MONTHS, MONTHS_LONG, thisMonth, thisYear, today } from '../lib/dates';
import { money, sum } from '../lib/money';
import { whoOwes } from '../lib/calc';
import { HomeValueReminder } from '../components/HomeValueReminder';

/** Dashboard: pick a month to see it up close. */
export function DashboardPage() {
  const { data, y, year } = useProperty();
  const nav = useNavigate();
  const [m, setM] = useState(year === thisYear() ? thisMonth() : year < thisYear() ? 12 : 1);
  const mv = y.months[m - 1];
  const people = y.people;
  const short = mv.leftover < 0;
  const bm = y.budget[m - 1];
  const goal = y.yr.goal_per_person_cents;
  const bal = whoOwes(y.settle.months[m - 1].balance, people);
  const ytd = y.months.slice(0, m);
  const ytdLeft = sum(ytd.map((x) => x.leftover));
  const ytdSpent = sum(y.budget.slice(0, m).map((b) => b.together));

  return (
    <Page title={`${data.property.nickname}: ${year}`} intro="Pick a month to see it up close. Typed amounts are used where you have them, expected amounts everywhere else.">
      <MonthChips value={m} onChange={setM} />
      <HomeValueReminder />
      {y.toFinish.length > 0 && (
        <Link to="/expenses?show=missing" className="alert">
          ⚠️ {y.toFinish.length} expense {y.toFinish.length === 1 ? 'entry still needs' : 'entries still need'} info <span aria-hidden>›</span>
        </Link>
      )}

      <Card title={`${MONTHS_LONG[m - 1]}`} action={<span className={`badge ${mv.basedOn === 'Actual' ? 'good' : ''}`}>Based on: {mv.basedOn.toLowerCase()}</span>}>
        <div className="stats">
          <Stat label="Rent in" value={<M c={mv.rentUsed} />} sub={`${mv.receivedCount} of ${mv.roomsRented} rooms typed in`} onClick={() => nav('/rent')} />
          <Stat label="Bills out" value={<M c={mv.billsUsed} />} sub="Mortgage, utilities, Wi-Fi" onClick={() => nav('/rent?tab=bills')} />
          <Stat label={short ? 'House is short' : 'House has left over'} value={<M c={mv.leftover} />} tone={short ? 'bad' : 'good'} sub="Rent minus bills" />
          <Stat
            label={short ? 'Who covers it' : 'Each gets'}
            value={people.length === 2 && short ? <>{people[0].name} covers {money(-mv.parts[people[0].id], { whole: true })}</> : <M c={mv.parts[people[0]?.id] ?? 0} />}
            sub={people.slice(short ? 1 : 0).map((p) => `${p.name} ${short ? 'covers' : 'gets'} ${money(Math.abs(mv.parts[p.id]), { whole: true })}`).join(' · ')}
          />
        </div>
      </Card>

      <Card title="Spending goal" action={<Link to="/budget" className="link-btn">Details ›</Link>}>
        <div className="row between"><span>Spent together</span><b><M c={bm.together} /> <span className="muted">of {money(goal * people.length, { whole: true })}</span></b></div>
        <Bar value={bm.together / Math.max(1, goal * people.length)} />
        <div className="stats mt">
          {people.map((p) => (
            <Stat key={p.id} label={`${p.name} has left`} value={<M c={bm.left[p.id]} />} sub={`of ${money(goal, { whole: true })}`} tone={bm.left[p.id] < 0 ? 'bad' : undefined} />
          ))}
        </div>
        <p className="muted small">Status: <b>{bm.status}</b></p>
      </Card>

      <Card title="Settle up" action={<Link to="/settle" className="link-btn">Open ›</Link>}>
        <p className="big-line">{bal.cents ? <>{bal.text} <b>{money(bal.cents)}</b></> : 'You are even. 🎉'}</p>
        <p className="muted small">As of the end of {MONTHS[m - 1]}, counting the {year - 1} carry-over and paybacks.</p>
      </Card>

      <Card title={`Year to date (Jan–${MONTHS[m - 1]})`}>
        <div className="stats">
          <Stat label="Rent" value={<M c={sum(ytd.map((x) => x.rentUsed))} whole />} />
          <Stat label="Bills" value={<M c={sum(ytd.map((x) => x.billsUsed))} whole />} />
          <Stat label="Left over or short" value={<M c={ytdLeft} whole />} tone={ytdLeft < 0 ? 'bad' : 'good'} />
          <Stat label="Spent together" value={<M c={ytdSpent} whole />} sub={`Goal ${money(goal * people.length * m, { whole: true })}`} />
        </div>
        <p className="muted small">{people.map((p) => `${p.name}'s part: ${money(sum(ytd.map((x) => x.parts[p.id])), { whole: true })}`).join(' · ')}</p>
      </Card>

      <Card title="Year at a glance">
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Month</th><th className="num">Rent</th><th className="num">Bills</th><th className="num">Left over</th><th className="num">Spent</th><th>Goal</th></tr></thead>
            <tbody>
              {y.months.map((x, i) => (
                <tr key={x.m} className={x.m === m ? 'sel' : ''} onClick={() => setM(x.m)}>
                  <td>{MONTHS[i]}</td>
                  <td className="num"><M c={x.rentUsed} whole /></td>
                  <td className="num"><M c={x.billsUsed} whole /></td>
                  <td className="num"><M c={x.leftover} whole /></td>
                  <td className="num"><M c={y.budget[i].together} whole /></td>
                  <td><Bar value={y.budget[i].together / Math.max(1, goal * people.length)} /></td>
                </tr>
              ))}
              <tr className="total">
                <td>Year</td>
                <td className="num"><M c={y.totals.rentUsed} whole /></td>
                <td className="num"><M c={y.totals.billsUsed} whole /></td>
                <td className="num"><M c={y.totals.leftover} whole /></td>
                <td className="num"><M c={sum(y.budget.map((b) => b.together))} whole /></td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">Today is {today()}. Tap a month to show it above.</p>
      </Card>
    </Page>
  );
}
