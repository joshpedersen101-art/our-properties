// Reading and writing the database. Every call runs as the signed-in person, so Row Level Security
// decides what they can see and change.
import type { ListKey, Property, PropertyData } from '../types';
import { TABLE_OF } from '../types';
import { supabase } from './supabase';

export class DbError extends Error {}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new DbError(friendly(res.error.message));
  return res.data;
}

export function friendly(msg: string): string {
  if (/row-level security|permission denied/i.test(msg)) return 'You do not have access to that. Are you signed in to the right account?';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'No connection. Check your internet and try again.';
  if (/JWT|token/i.test(msg)) return 'Your sign-in expired. Please sign in again.';
  return msg;
}

export async function listProperties(): Promise<Property[]> {
  return check(await supabase.from('properties').select('*').order('created_at')) as Property[];
}

/** Everything for one property, loaded in parallel. Pages are small enough to keep it all in memory. */
export async function loadProperty(id: string): Promise<PropertyData> {
  const [property, ...lists] = await Promise.all([
    supabase.from('properties').select('*').eq('id', id).single(),
    ...Object.values(TABLE_OF).map((t) => fetchAll(t, id)),
  ]);
  const data = { property: check(property) as Property } as PropertyData;
  (Object.keys(TABLE_OF) as ListKey[]).forEach((k, i) => {
    (data as unknown as Record<string, unknown>)[k] = lists[i];
  });
  return normalize(data);
}

export async function loadList(key: ListKey, propertyId: string) {
  return fetchAll(TABLE_OF[key], propertyId);
}

async function fetchAll(table: string, propertyId: string): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await supabase.from(table).select('*').eq('property_id', propertyId).range(from, from + 999)) as unknown[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Postgres numerics may arrive as strings; make sure money and percents are numbers. */
export function normalize(d: PropertyData): PropertyData {
  const n = (v: unknown) => (v == null || v === '' ? null : Number(v));
  d.people.forEach((p) => (p.ownership_pct = Number(p.ownership_pct)));
  d.years.forEach((y) => (y.mileage_rate_cents = Number(y.mileage_rate_cents)));
  d.trips.forEach((t) => (t.miles = Number(t.miles)));
  const p = d.property;
  p.loan_rate_pct = n(p.loan_rate_pct);
  p.depreciation_years = Number(p.depreciation_years);
  p.value_haircut_pct = Number(p.value_haircut_pct);
  return d;
}

export async function upsert(table: string, rows: object | object[]) {
  const list = Array.isArray(rows) ? rows : [rows];
  for (let i = 0; i < list.length; i += 500) check(await supabase.from(table).upsert(list.slice(i, i + 500)));
}

export async function insert(table: string, rows: object | object[]) {
  const list = Array.isArray(rows) ? rows : [rows];
  for (let i = 0; i < list.length; i += 500) check(await supabase.from(table).insert(list.slice(i, i + 500)));
}

export async function update(table: string, id: string, patch: object) {
  check(await supabase.from(table).update(patch).eq('id', id));
}

export async function remove(table: string, id: string) {
  check(await supabase.from(table).delete().eq('id', id));
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  return check(await supabase.rpc(fn, args)) as T;
}

// ── Receipt photos (private bucket; shown with short-lived signed links) ──

export async function uploadFile(bucket: 'receipts' | 'deal-photos', folder: string, blob: Blob): Promise<string> {
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  check(await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false }));
  return path;
}

const signed = new Map<string, { url: string; until: number }>();
export async function fileUrl(bucket: 'receipts' | 'deal-photos', path: string): Promise<string> {
  const hit = signed.get(bucket + path);
  if (hit && hit.until > Date.now()) return hit.url;
  const res = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (res.error) throw new DbError(friendly(res.error.message));
  signed.set(bucket + path, { url: res.data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return res.data.signedUrl;
}

export async function removeFile(bucket: 'receipts' | 'deal-photos', path: string) {
  await supabase.storage.from(bucket).remove([path]);
}

/** Calls `onChange(table)` whenever a row the user can see changes, on either phone. */
export function subscribe(tables: string[], onChange: (table: string) => void) {
  const channel = supabase.channel(`live-${crypto.randomUUID()}`);
  for (const table of tables) channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table));
  channel.subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Remove yourself from a property (it stays for the other owners). */
export async function leaveProperty(propertyId: string, userId: string) {
  check(await supabase.from('property_members').delete().eq('property_id', propertyId).eq('user_id', userId));
}
