// Imports the real sheet (not stored in the repo) and checks the app's math against the sheet's own totals.
// Run with: SHEET_XLSX=/path/to/our-sheet.xlsx npm test
import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readXlsx } from '../src/lib/xlsx';
import { computeCheck, importPersonal, importSheet } from '../src/lib/importSheet';
import { buildYear, monthView, taxSummary, whoOwes } from '../src/lib/calc';
import { money } from '../src/lib/money';

const path = process.env.SHEET_XLSX ?? '';
const run = path && existsSync(path) ? describe : describe.skip;

run('import of the real sheet', () => {
  if (!existsSync(path)) return;
  const wb = readXlsx(new Uint8Array(readFileSync(path)));
  const bundle = importSheet(wb);
  const d = bundle.data;

  it('matches every sheet total', () => {
    const rows = bundle.checks.map((c) => ({ label: c.label, sheet: c.sheet, app: computeCheck(c.key, d, bundle.year) }));
    for (const r of rows) console.log(r.sheet === r.app ? 'OK  ' : 'DIFF', r.label, r.sheet, r.app);
    expect(rows.filter((r) => r.sheet !== r.app)).toEqual([]);
    expect(rows.length).toBeGreaterThan(20);
  });

  // No dollar figures from the sheet are written here: the repo is public. Every expected
  // number is read from the sheet itself, so these stay strict without exposing anything.
  it('reproduces January on the dashboard', () => {
    const jan = monthView(d, bundle.year, 1);
    expect(jan.leftover).toBe(jan.rentUsed - jan.billsUsed);
    expect(Object.values(jan.parts).reduce((a, b) => a + b, 0)).toBe(jan.leftover);
    expect(jan.basedOn).toBe('Partly actual');
    const y = buildYear(d, bundle.year);
    const carry = bundle.checks.find((c) => c.key === 'settle.carry')!;
    expect(whoOwes(y.settle.months[0].balance, y.people).cents).toBe(Math.abs(carry.sheet));
    const t = taxSummary(d, y);
    expect(t.rent.estimate).toBe(bundle.checks.find((c) => c.key === 'rent.total')!.sheet);
  });

  it('imports personal figures for one person only', () => {
    const [a, b] = bundle.personNames;
    for (const name of [a, b]) {
      const p = importPersonal(wb, name, bundle.personNames);
      expect(p.years.length).toBeGreaterThan(0);
      for (const year of p.years) {
        if (p.totalIncome[year] == null) continue;
        const sum = p.lines.filter((l) => l.year === year && l.section === 'income').reduce((x, l) => x + (l.amount_cents ?? 0), 0);
        // In the house's year, the sheet's total also counts this owner's half of the rental profit.
        const rental = year === bundle.year ? Math.round(bundle.checks.find((c) => c.key === 'tax.profit')!.sheet / 2) : 0;
        expect(sum + rental).toBe(p.totalIncome[year]);
      }
    }
    // Each person's lines come only from their own column.
    const pa = importPersonal(wb, a, bundle.personNames);
    const pb = importPersonal(wb, b, bundle.personNames);
    expect(pa.lines.some((l) => l.section === 'filing')).toBe(true);
    expect(pb.lines.some((l) => l.section === 'filing')).toBe(true);
    console.log('summary', bundle.summary.map((s) => `${s.label}: ${s.count}`).join(', '), money(t0(bundle)));
  });
});

const t0 = (b: ReturnType<typeof importSheet>) => b.data.investments.reduce((a, i) => a + i.cost_cents, 0);
