// A tiny .xlsx reader: enough to read cell values (as last calculated by Google Sheets) and links.
// Runs entirely on the phone. Nothing is uploaded anywhere.
import { strFromU8, unzipSync } from 'fflate';

export type Cell = string | number | boolean | null;

export interface Sheet {
  name: string;
  cells: Map<string, Cell>;
  links: Map<string, string>;
  /** Value at an address like "B5" (null when empty). */
  get(addr: string): Cell;
  num(addr: string): number | null;
  str(addr: string): string;
}

export interface Workbook {
  sheets: Map<string, Sheet>;
  sheet(name: string): Sheet;
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decode(m[1]) : null;
};

/** Text of every <t> inside a fragment, joined (rich text comes in several runs). */
const allText = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');

function relsMap(xml: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!xml) return out;
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id');
    const target = attr(m[0], 'Target');
    if (id && target) out.set(id, target);
  }
  return out;
}

export function readXlsx(data: Uint8Array): Workbook {
  const files = unzipSync(data);
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : undefined);
  const shared = [...(text('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => allText(m[1]));
  const wbRels = relsMap(text('xl/_rels/workbook.xml.rels'));
  const sheets = new Map<string, Sheet>();
  for (const m of (text('xl/workbook.xml') ?? '').matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name') ?? '';
    const rid = attr(m[0], 'r:id') ?? '';
    let target = wbRels.get(rid) ?? '';
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = text(target) ?? '';
    const cells = new Map<string, Cell>();
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = c[1];
      const body = c[2] ?? '';
      const r = attr(' ' + tag, 'r');
      if (!r) continue;
      const t = attr(' ' + tag, 't');
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value: Cell = null;
      if (t === 's') value = v != null ? shared[Number(v)] ?? null : null;
      else if (t === 'inlineStr') value = allText(body);
      else if (t === 'str' || t === 'e') value = v != null ? decode(v) : null;
      else if (t === 'b') value = v === '1';
      else if (v != null && v !== '') value = Number(v);
      if (value !== null && value !== '') cells.set(r, value);
    }
    const links = new Map<string, string>();
    const dir = target.slice(0, target.lastIndexOf('/'));
    const file = target.slice(target.lastIndexOf('/') + 1);
    const sheetRels = relsMap(text(`${dir}/_rels/${file}.rels`));
    for (const h of xml.matchAll(/<hyperlink\b[^>]*>/g)) {
      const ref = attr(h[0], 'ref');
      const id = attr(h[0], 'r:id');
      const url = id ? sheetRels.get(id) : null;
      if (ref && url) links.set(ref.split(':')[0], url);
    }
    const get = (addr: string) => cells.get(addr) ?? null;
    sheets.set(name, {
      name, cells, links, get,
      num: (addr) => {
        const v = get(addr);
        if (typeof v === 'number') return v;
        if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v.replace(/[$,]/g, '')))) return Number(v.replace(/[$,]/g, ''));
        return null;
      },
      str: (addr) => {
        const v = get(addr);
        return v == null ? '' : String(v).trim();
      },
    });
  }
  return {
    sheets,
    sheet(name: string) {
      const s = sheets.get(name) ?? [...sheets.values()].find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
      if (!s) throw new Error(`The file has no "${name}" tab. Is this the right spreadsheet?`);
      return s;
    },
  };
}

/** Column letters for 0-based index: 0 → A, 25 → Z, 26 → AA. */
export function col(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
