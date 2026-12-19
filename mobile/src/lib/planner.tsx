import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { useOutfits, type Outfit } from './outfits';

export type WearEvent = { worn_date: string; outfit_id: string | null; outfit_snapshot: Outfit; recorded_at: string };
type Schedule = { planned_date: string; outfit_id: string };
type Usage = Record<string, { count: number; lastWorn: string }>;

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateInTimezone(timezone: string) {
  const now = new Date();
  let formatter: Intl.DateTimeFormat;
  try { formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch { formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }); }
  const parts = formatter.formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export function dateFromKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function client() {
  if (!supabase) throw new Error('Supabase is unavailable.');
  return supabase;
}

async function readSchedule(userId: string) {
  const rows: Schedule[] = [];
  for (let from = 0; ; from += 100) {
    const { data, error } = await client().from('outfit_schedule').select('planned_date,outfit_id').eq('user_id', userId).order('planned_date').range(from, from + 99);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

async function readHistory(userId: string) {
  const rows: WearEvent[] = [];
  for (let from = 0; ; from += 100) {
    const { data, error } = await client().from('outfit_wear_events').select('worn_date,outfit_id,outfit_snapshot,recorded_at').eq('user_id', userId).order('worn_date', { ascending: false }).range(from, from + 99);
    if (error) throw error;
    rows.push(...data as WearEvent[]);
    if (data.length < 100) return rows;
  }
}

async function readTimezone(userId: string) {
  const { data, error } = await client().from('profiles').select('timezone').eq('user_id', userId).single();
  if (error) throw error;
  return data.timezone as string;
}

type PlannerContextValue = {
  today: string;
  planned: Record<string, string>;
  history: WearEvent[];
  usage: Usage;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  plan: (date: string, outfitId: string, replace: boolean) => Promise<void>;
  move: (from: string, to: string, outfitId: string) => Promise<void>;
  removePlan: (date: string, outfitId: string) => Promise<void>;
  markWorn: (date: string, outfitId: string) => Promise<void>;
  removeWear: (date: string, recordedAt: string) => Promise<void>;
};
const PlannerContext = createContext<PlannerContextValue | null>(null);

export function PlannerProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const { saved, loading: savedLoading } = useOutfits();
  const [timezone, setTimezone] = useState('Asia/Manila');
  const [schedule, setSchedule] = useState<Schedule[]>([]);
  const [history, setHistory] = useState<WearEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++sequence.current;
    try {
      const [plans, wears, zone] = await Promise.all([readSchedule(userId), readHistory(userId), readTimezone(userId)]);
      if (request === sequence.current) { setSchedule(plans); setHistory(wears); setTimezone(zone); setError(''); }
    } catch (failure) {
      if (request === sequence.current) setError(failure instanceof Error ? failure.message : 'Unable to load calendar and wear history.');
      throw failure;
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(refresh).catch(() => {});
    return () => { sequence.current += 1; };
  }, [refresh]);

  async function plan(date: string, outfitId: string, replace: boolean) {
    const { error } = await client().rpc('schedule_outfit', { p_date: date, p_outfit_id: outfitId, p_replace: replace });
    if (error) throw new Error(error.message);
    await refresh();
  }

  async function move(from: string, to: string, outfitId: string) {
    const { error } = await client().rpc('reschedule_outfit', { p_from: from, p_to: to, p_outfit_id: outfitId });
    if (error) throw new Error(error.message);
    await refresh();
  }

  async function removePlan(date: string, outfitId: string) {
    const { error } = await client().from('outfit_schedule').delete().eq('planned_date', date).eq('outfit_id', outfitId).select('planned_date').single();
    if (error) throw new Error(error.message);
    await refresh();
  }

  async function markWorn(date: string, outfitId: string) {
    const { error } = await client().rpc('record_outfit_wear', { p_date: date, p_outfit_id: outfitId });
    if (error) throw new Error(error.message);
    await refresh();
  }

  async function removeWear(date: string, recordedAt: string) {
    const { error } = await client().from('outfit_wear_events').delete().eq('worn_date', date).eq('recorded_at', recordedAt).select('worn_date').single();
    if (error) throw new Error(error.message);
    await refresh();
  }

  const savedIds = new Set(saved.map(outfit => outfit.id));
  const planned = Object.fromEntries(schedule.filter(row => savedLoading || savedIds.has(row.outfit_id)).map(row => [row.planned_date, row.outfit_id]));
  const usage: Usage = {};
  for (const event of history) {
    for (const item of event.outfit_snapshot.items) {
      const previous = usage[item.id];
      usage[item.id] = { count: (previous?.count ?? 0) + 1, lastWorn: previous?.lastWorn && previous.lastWorn > event.worn_date ? previous.lastWorn : event.worn_date };
    }
  }
  return <PlannerContext.Provider value={{ today: dateInTimezone(timezone), planned, history, usage, loading, error, refresh, plan, move, removePlan, markWorn, removeWear }}>{children}</PlannerContext.Provider>;
}

export function usePlanner() {
  const context = useContext(PlannerContext);
  if (!context) throw new Error('PlannerProvider is missing');
  return context;
}
