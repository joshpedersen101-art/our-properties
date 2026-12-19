import { describe, expect, it } from 'vitest';
import { interestOverMonths, money, parseMoney, payment, pctOf, rnd } from '../src/lib/money';
import { dealResult, emptyDeal, splitByOwnership } from '../src/lib/calc';

describe('money', () => {
  it('rounds halves away from zero like a spreadsheet', () => {
    expect(rnd(2.5)).toBe(3);
    expect(rnd(-59702.5)).toBe(-59703);
    expect(pctOf(50000100, 3.5)).toBe(1750004);
  });
  it('parses typed amounts into cents', () => {
    expect(parseMoney('31.94')).toBe(3194);
    expect(parseMoney('$1,234.5')).toBe(123450);
    expect(parseMoney('(45)')).toBe(-4500);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNaN();
    expect(money(-123456)).toBe('−$1,234.56');
  });
  it('figures loan payments like PMT and CUMIPMT', () => {
    expect(payment(40000000, 6, 30)).toBe(239820);
    expect(interestOverMonths(40000000, 6, 30, 12)).toBe(2386638);
    expect(payment(38000000, 5.5, 30)).toBe(215760);
  });
  it('splits by ownership so parts always add up', () => {
    const people = [{ id: 'a', ownership_pct: 50 }, { id: 'b', ownership_pct: 50 }] as never;
    expect(splitByOwnership(-119405, people)).toEqual({ a: -59703, b: -59702 });
  });
  it('analyzes a deal', () => {
    const r = dealResult({ ...emptyDeal(), price_cents: 40000000, down_pct: 20, rate_pct: 6, closing_cents: 0, rehab_cents: 0,
      rooms: [{ label: 'A', rent_cents: 200000, we_live_here: false }, { label: 'B', rent_cents: 200000, we_live_here: true }],
      vacancy_pct: 0, property_tax_cents: 0, insurance_cents: 0, hoa_cents: 0, utilities_cents: 0, maintenance_pct: 0, capex_pct: 0, management_pct: 0, house_hack: true });
    expect(r.pi).toBe(payment(32000000, 6, 30));
    expect(r.grossRent).toBe(200000);
    expect(r.fullRent).toBe(400000);
    expect(r.onePercent).toBeCloseTo(0.01);
    expect(r.breakEvenRent).toBe(r.pi);
    expect(r.cashToClose).toBe(8000000);
  });
});
