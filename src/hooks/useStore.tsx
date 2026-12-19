// App-wide state: who is signed in, their properties, the selected property's data and year,
// and live sync so the other person's changes show up right away.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { ListKey, Person, Property, PropertyData } from '../types';
import { TABLE_OF } from '../types';
import { supabase } from '../lib/supabase';
import * as db from '../lib/db';
import { buildYear } from '../lib/calc';
import type { YearView } from '../lib/calc';
import { thisYear } from '../lib/dates';
import { useToast } from './useToast';

type Row<K extends ListKey> = PropertyData[K][number];

interface Store {
  session: Session | null;
  authReady: boolean;
  userId: string;
  properties: Property[];
  propertiesReady: boolean;
  propertyId: string | null;
  setPropertyId: (id: string | null) => void;
  data: PropertyData | null;
  loading: boolean;
  loadError: string | null;
  year: number;
  setYear: (y: number) => void;
  yearView: YearView | null;
  me: Person | undefined;
  save: <K extends ListKey>(key: K, row: Row<K>) => Promise<boolean>;
  saveMany: <K extends ListKey>(key: K, rows: Row<K>[]) => Promise<boolean>;
  remove: <K extends ListKey>(key: K, id: string) => Promise<boolean>;
  saveProperty: (patch: Partial<Property>) => Promise<boolean>;
  reload: () => Promise<void>;
  refreshProperties: () => Promise<Property[]>;
  passwordRecovery: boolean;
  clearRecovery: () => void;
}

const Ctx = createContext<Store | null>(null);
const PROP_KEY = 'current-property';
const YEAR_KEY = 'current-year';

export function StoreProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [passwordRecovery, setRecovery] = useState(false);
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertiesReady, setPropertiesReady] = useState(false);
  const [propertyId, setPid] = useState<string | null>(() => localStorage.getItem(PROP_KEY));
  const [data, setData] = useState<PropertyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [yearChoice, setYearChoice] = useState<number | null>(() => Number(localStorage.getItem(YEAR_KEY)) || null);
  const userId = session?.user.id ?? '';

  // ── Sign-in state ──
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setData(null);
        setProperties([]);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refreshProperties = useCallback(async () => {
    const list = await db.listProperties();
    setProperties(list);
    setPropertiesReady(true);
    return list;
  }, []);

  useEffect(() => {
    if (!userId) return;
    setPropertiesReady(false);
    refreshProperties().catch((e) => {
      setLoadError((e as Error).message);
      setPropertiesReady(true);
    });
    // Make sure there is a profile row with a display name.
    supabase.from('profiles').upsert({ id: userId, display_name: session?.user.email?.split('@')[0] ?? '' }, { onConflict: 'id', ignoreDuplicates: true }).then(() => {});
  }, [userId, refreshProperties, session?.user.email]);

  // Pick a property: the saved one if it still exists, otherwise the first.
  useEffect(() => {
    if (!propertiesReady) return;
    if (!properties.length) {
      if (propertyId) setPid(null);
      return;
    }
    if (!propertyId || !properties.some((p) => p.id === propertyId)) setPid(properties[0].id);
  }, [propertiesReady, properties, propertyId]);

  const setPropertyId = useCallback((id: string | null) => {
    setPid(id);
    if (id) localStorage.setItem(PROP_KEY, id);
    else localStorage.removeItem(PROP_KEY);
  }, []);

  const reload = useCallback(async () => {
    if (!propertyId || !userId) return;
    setLoading(true);
    try {
      const d = await db.loadProperty(propertyId);
      setData(d);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [propertyId, userId]);

  useEffect(() => {
    setData((d) => (d && d.property.id === propertyId ? d : null));
    reload();
  }, [reload, propertyId]);

  // ── Live sync: refetch just the table that changed (debounced) ──
  const pending = useRef(new Set<string>());
  const timer = useRef<number>(0);
  useEffect(() => {
    if (!propertyId || !userId) return;
    const keyOfTable = Object.fromEntries(Object.entries(TABLE_OF).map(([k, t]) => [t, k as ListKey]));
    const flush = async () => {
      const tables = [...pending.current];
      pending.current.clear();
      try {
        if (tables.includes('properties') || tables.includes('property_members')) {
          await refreshProperties();
          const fresh = await db.loadProperty(propertyId);
          setData(fresh);
          return;
        }
        const results = await Promise.all(tables.map((t) => db.loadList(keyOfTable[t], propertyId)));
        setData((d) => {
          if (!d || d.property.id !== propertyId) return d;
          const next = { ...d } as PropertyData;
          tables.forEach((t, i) => ((next as unknown as Record<string, unknown>)[keyOfTable[t]] = results[i]));
          return db.normalize(next);
        });
      } catch {
        /* offline: the next change or reopening will catch up */
      }
    };
    const unsub = db.subscribe([...Object.values(TABLE_OF), 'properties', 'property_members'], (table) => {
      pending.current.add(table);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 350);
    });
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [propertyId, userId, reload, refreshProperties]);

  // ── Year ──
  const yearsAvailable = useMemo(() => (data ? data.years.map((y) => y.year).sort((a, b) => a - b) : []), [data]);
  const defaultYear = yearsAvailable.length ? yearsAvailable[yearsAvailable.length - 1] : thisYear();
  const year = yearChoice && (yearsAvailable.includes(yearChoice) || !yearsAvailable.length) ? yearChoice : defaultYear;
  const setYear = useCallback((y: number) => {
    setYearChoice(y);
    localStorage.setItem(YEAR_KEY, String(y));
  }, []);
  const yearView = useMemo(() => (data ? buildYear(data, year) : null), [data, year]);
  const me = data?.people.find((p) => p.user_id === userId);

  // ── Writes: change the screen right away, then save; undo on failure ──
  const fail = useCallback(
    (e: unknown) => {
      toast.show((e as Error).message || 'Could not save', 'error');
      reload();
      return false;
    },
    [toast, reload],
  );

  const save = useCallback(
    async <K extends ListKey>(key: K, row: Row<K>) => {
      setData((d) => {
        if (!d) return d;
        const list = d[key] as Row<K>[];
        const i = list.findIndex((r) => (r as { id: string }).id === (row as { id: string }).id);
        const nextList = i >= 0 ? list.map((r, j) => (j === i ? row : r)) : [...list, row];
        return { ...d, [key]: nextList };
      });
      try {
        await db.upsert(TABLE_OF[key], row as object);
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [fail],
  );

  const saveMany = useCallback(
    async <K extends ListKey>(key: K, rows: Row<K>[]) => {
      if (!rows.length) return true;
      setData((d) => {
        if (!d) return d;
        const byId = new Map((d[key] as Row<K>[]).map((r) => [(r as { id: string }).id, r]));
        rows.forEach((r) => byId.set((r as { id: string }).id, r));
        return { ...d, [key]: [...byId.values()] };
      });
      try {
        await db.upsert(TABLE_OF[key], rows as object[]);
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [fail],
  );

  const remove = useCallback(
    async <K extends ListKey>(key: K, id: string) => {
      setData((d) => (d ? { ...d, [key]: (d[key] as Row<K>[]).filter((r) => (r as { id: string }).id !== id) } : d));
      try {
        await db.remove(TABLE_OF[key], id);
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [fail],
  );

  const saveProperty = useCallback(
    async (patch: Partial<Property>) => {
      if (!data) return false;
      const id = data.property.id;
      setData((d) => (d ? { ...d, property: { ...d.property, ...patch } } : d));
      setProperties((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      try {
        await db.update('properties', id, patch);
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [data, fail],
  );

  const value: Store = {
    session, authReady, userId, properties, propertiesReady, propertyId, setPropertyId, data, loading, loadError,
    year, setYear, yearView, me, save, saveMany, remove, saveProperty, reload, refreshProperties,
    passwordRecovery, clearRecovery: () => setRecovery(false),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** For screens that only render once a property is loaded. */
export function useProperty() {
  const s = useStore();
  if (!s.data || !s.yearView) throw new Error('No property loaded');
  return { ...s, data: s.data, y: s.yearView };
}
