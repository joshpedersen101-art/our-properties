// Small building blocks used on every screen. Big tap targets, plain words.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { centsToInput, money, parseMoney } from '../lib/money';
import { MONTHS } from '../lib/dates';
import { TopBar } from './TopBar';

/** A screen: top bar, title, and the one line that says what the screen is for. */
export function Page({ title, intro, back, actions, children, wide }: {
  title: string;
  intro?: ReactNode;
  back?: boolean | string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="page">
      <TopBar back={back} />
      <main className={`content ${wide ? 'wide' : ''}`}>
        <div className="page-head">
          <div className="grow">
            <h1>{title}</h1>
            {intro && <p className="intro">{intro}</p>}
          </div>
          {actions && <div className="page-actions">{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function BackButton({ to }: { to?: string }) {
  const nav = useNavigate();
  return (
    <button className="icon-btn" aria-label="Back" onClick={() => (to ? nav(to) : history.length > 1 ? nav(-1) : nav('/'))}>
      ‹
    </button>
  );
}

export function Field({ label, hint, children, className = '' }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** Money box. Shows "12.50", gives back cents (or null when empty). */
export function MoneyInput({ value, onChange, placeholder = '0.00', big, autoFocus, id, allowNegative }: {
  value: number | null | undefined;
  onChange: (cents: number | null) => void;
  placeholder?: string;
  big?: boolean;
  autoFocus?: boolean;
  id?: string;
  allowNegative?: boolean;
}) {
  const [text, setText] = useState(centsToInput(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      const parsed = parseMoney(text);
      if (parsed !== value) setText(centsToInput(value));
    }
  }, [value, text]);
  return (
    <div className={`money-input ${big ? 'big' : ''}`}>
      <span className="money-sign">$</span>
      <input
        id={id}
        inputMode={allowNegative ? 'text' : 'decimal'}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const c = parseMoney(e.target.value);
          if (c === null || !Number.isNaN(c)) {
            last.current = c;
            onChange(c);
          }
        }}
        onBlur={() => {
          const c = parseMoney(text);
          if (c != null && !Number.isNaN(c)) setText(centsToInput(c));
        }}
      />
    </div>
  );
}

/** Plain number box (percent, miles, years). */
export function NumberInput({ value, onChange, suffix, step = 'any', placeholder, id }: {
  value: number | null | undefined;
  onChange: (n: number | null) => void;
  suffix?: string;
  step?: string;
  placeholder?: string;
  id?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value == null ? '' : String(value));
    }
  }, [value]);
  return (
    <div className="money-input">
      <input
        id={id}
        inputMode="decimal"
        step={step}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const t = e.target.value.replace(/[,%\s]/g, '');
          if (t === '') {
            last.current = null;
            onChange(null);
          } else if (!Number.isNaN(Number(t))) {
            last.current = Number(t);
            onChange(Number(t));
          }
        }}
      />
      {suffix && <span className="money-suffix">{suffix}</span>}
    </div>
  );
}

export function Segmented<T extends string | number | null>({ options, value, onChange, small }: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className={`segmented ${small ? 'small' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={o.value === value} key={String(o.value)} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Jan … Dec as a scrolling row of chips. 0 = "All". */
export function MonthChips({ value, onChange, allowAll, marks }: { value: number; onChange: (m: number) => void; allowAll?: boolean; marks?: Record<number, string> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [value]);
  return (
    <div className="chips scroll" ref={ref}>
      {allowAll && <button type="button" className={value === 0 ? 'chip on' : 'chip'} onClick={() => onChange(0)}>All</button>}
      {MONTHS.map((m, i) => (
        <button type="button" key={m} className={value === i + 1 ? 'chip on' : 'chip'} onClick={() => onChange(i + 1)}>
          {m}
          {marks?.[i + 1] && <span className={`dot ${marks[i + 1]}`} />}
        </button>
      ))}
    </div>
  );
}

/** Money with a red tone when it is negative. */
export function M({ c, whole, signed, tone = true }: { c: number | null | undefined; whole?: boolean; signed?: boolean; tone?: boolean }) {
  if (c == null) return <span className="muted">—</span>;
  return <span className={tone && c < 0 ? 'neg' : ''}>{signed && c > 0 ? '+' : ''}{money(c, { whole })}</span>;
}

export function Stat({ label, value, sub, tone, onClick }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn'; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`stat ${tone ?? ''} ${onClick ? 'tappable' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </Tag>
  );
}

/** Slides up from the bottom. Closes on the backdrop or Escape. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', fn);
    document.body.classList.add('sheet-open');
    return () => {
      document.removeEventListener('keydown', fn);
      document.body.classList.remove('sheet-open');
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          {title && <h2>{title}</h2>}
          <button className="icon-btn small" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** A delete button that asks "Sure?" on the first tap. */
export function DeleteButton({ onDelete, label = 'Delete', small }: { onDelete: () => void; label?: string; small?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`btn danger ${small ? 'small' : ''}`} onClick={() => (armed ? onDelete() : setArmed(true))}>
      {armed ? 'Tap again to delete' : label}
    </button>
  );
}

export function Empty({ icon = '📭', children }: { icon?: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>{icon}</div>
      <div>{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle-row">
      <span className="grow">{label}</span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Small progress bar (0–1+), red when over. */
export function Bar({ value, over }: { value: number; over?: boolean }) {
  return (
    <div className="bar" aria-hidden>
      <div className={`bar-fill ${over || value > 1 ? 'over' : ''}`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const uid = () => crypto.randomUUID();

/** Text box that saves when you leave it (so live sync never fights your typing). */
export function EditText({ value, onSave, placeholder, multiline, label, className }: {
  value: string;
  onSave: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  label?: string;
  className?: string;
}) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setV(value);
  }, [value]);
  const props = {
    value: v,
    placeholder,
    'aria-label': label ?? placeholder,
    className,
    onFocus: () => (focused.current = true),
    onChange: (e: { target: { value: string } }) => setV(e.target.value),
    onBlur: () => {
      focused.current = false;
      if (v !== value) onSave(v);
    },
  };
  return multiline ? <textarea rows={2} {...props} /> : <input {...props} />;
}

/** Money box that saves when you leave it. */
export function EditMoney({ value, onSave, allowNull = true }: { value: number | null; onSave: (c: number | null) => void; allowNull?: boolean }) {
  const [v, setV] = useState<number | null>(value);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wrap.current?.contains(document.activeElement)) setV(value);
  }, [value]);
  return (
    <div ref={wrap} onBlur={() => v !== value && (allowNull || v != null) && onSave(v)}>
      <MoneyInput value={v} onChange={setV} />
    </div>
  );
}

/** Number box that saves when you leave it. */
export function EditNumber({ value, onSave, suffix }: { value: number | null; onSave: (n: number | null) => void; suffix?: string }) {
  const [v, setV] = useState<number | null>(value);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wrap.current?.contains(document.activeElement)) setV(value);
  }, [value]);
  return (
    <div ref={wrap} onBlur={() => v !== value && onSave(v)}>
      <NumberInput value={v} onChange={setV} suffix={suffix} />
    </div>
  );
}
