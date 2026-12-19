// Free, on-phone receipt reading with Tesseract.js. Nothing is sent to a paid service: the text
// recognizer and its English data download once from a free public CDN and then run on the phone.
import { parseMoney } from './money';
import { MONTHS } from './dates';

export interface ReceiptGuess {
  amountCents: number | null;
  store: string;
  date: string | null;
  text: string;
}

const KNOWN_STORES = [
  'Home Depot', "Lowe's", 'Lowes', 'Walmart', 'Costco', 'Amazon', 'Target', 'Ace Hardware', 'Harbor Freight', 'Sherwin-Williams',
  "Smith's", 'Maceys', 'WinCo', 'Sam\'s Club', 'IKEA', 'Menards', 'True Value', 'Best Buy', 'Sportsman', 'Dollar Tree', 'Walgreens', 'CVS',
];

/** Reads the text on a receipt photo. `onProgress` gets 0–1. */
export async function readReceipt(image: Blob, onProgress?: (p: number, status: string) => void): Promise<ReceiptGuess> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m: { progress: number; status: string }) => onProgress?.(m.progress, m.status),
  });
  try {
    const { data } = await worker.recognize(image);
    return guessFromText(data.text);
  } finally {
    await worker.terminate();
  }
}

const MONEY_RE = /\$?\s?(\d{1,3}(?:,\d{3})*|\d+)[.,](\d{2})(?!\d)/g;

function amountsIn(line: string): number[] {
  return [...line.matchAll(MONEY_RE)].map((m) => parseMoney(`${m[1].replace(/,/g, '')}.${m[2]}`)!).filter((c) => c != null && !Number.isNaN(c));
}

/** Picks the total, store and date out of recognized receipt text. Exported for tests. */
export function guessFromText(text: string): ReceiptGuess {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Amount: the "total" line (not subtotal), else the biggest amount on the receipt.
  let amountCents: number | null = null;
  const totalLines = lines.filter((l) => /\b(grand\s*total|total|amount\s*due|balance\s*due|amount)\b/i.test(l) && !/sub\s*-?\s*total|savings|tax\b(?!.*total)|items?\b/i.test(l));
  for (const l of totalLines) {
    const a = amountsIn(l);
    if (a.length) amountCents = Math.max(amountCents ?? 0, a[a.length - 1]);
  }
  if (amountCents == null) {
    const all = lines.flatMap(amountsIn);
    if (all.length) amountCents = Math.max(...all);
  }

  // Store: a well-known name if we spot one, else the first line that looks like a name.
  const joined = lines.join(' ').toLowerCase();
  let store = KNOWN_STORES.find((s) => joined.includes(s.toLowerCase().replace(/'/g, '')) || joined.includes(s.toLowerCase())) ?? '';
  if (store === 'Lowes') store = "Lowe's";
  if (!store) {
    const first = lines.find((l) => /[a-z]{3,}/i.test(l) && (l.match(/\d/g)?.length ?? 0) < l.length / 3 && !/receipt|welcome|thank/i.test(l));
    store = first ? titleCase(first.replace(/[^a-z0-9&' .-]/gi, ' ').replace(/\s+/g, ' ').trim()).slice(0, 40) : '';
  }

  return { amountCents, store, date: findDate(text), text };
}

function findDate(text: string): string | null {
  const pad = (n: number) => String(n).padStart(2, '0');
  const ok = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100;
  let m = text.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m && ok(+m[1], +m[2], +m[3])) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (ok(y, +m[1], +m[2])) return `${y}-${pad(+m[1])}-${pad(+m[2])}`;
  }
  m = text.match(new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i'));
  if (m) {
    const mi = MONTHS.findIndex((x) => x.toLowerCase() === m![1].slice(0, 3).toLowerCase()) + 1;
    if (ok(+m[3], mi, +m[2])) return `${m[3]}-${pad(mi)}-${pad(+m[2])}`;
  }
  return null;
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
