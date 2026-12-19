import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export type OutfitPiece = { id: string; name: string; category: string; color: string; swatch: string; removed?: boolean };
export type Outfit = { signature: string; name: string; style: string; occasion: string; rationale: string; items: OutfitPiece[]; missing: string[] };
export type SavedOutfit = Outfit & { id: string; favorite: boolean };
export type GenerationResult = { results: Outfit[]; has_more: boolean; message: string | null };
type SavedRow = {
  id: string; signature: string; name: string; style: string; occasion: string; rationale: string; favorite: boolean;
  outfit_items: { clothing_item_id: string | null; position: number; item_snapshot: OutfitPiece }[];
};

function client() {
  if (!supabase) throw new Error('Supabase is unavailable.');
  return supabase;
}

export async function generateOutfits(style: string | null, occasion: string | null, exclude: string[] = [], prospectiveId?: string): Promise<GenerationResult> {
  const { data: { session }, error } = await client().auth.getSession();
  if (error || !session) throw new Error('Sign in to generate outfits.');
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Outfit generation service is not configured.');
  const response = await fetch(`${api}/v1/outfits/generate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ style, occasion, limit: 6, exclude, prospective_id: prospectiveId }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Unable to generate outfits. Try again.');
  return result as GenerationResult;
}

async function fetchSaved(userId: string): Promise<SavedOutfit[]> {
  const saved: SavedRow[] = [];
  const pageSize = 100;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client().from('outfits').select('id,signature,name,style,occasion,rationale,favorite,outfit_items(clothing_item_id,position,item_snapshot)').eq('user_id', userId).order('created_at', { ascending: false }).order('id').range(from, from + pageSize - 1);
    if (error) throw error;
    saved.push(...data as SavedRow[]);
    if (data.length < pageSize) break;
  }
  return saved.map(({ outfit_items, ...row }) => {
    const items = [...outfit_items].sort((a, b) => a.position - b.position).map(item => ({ ...item.item_snapshot, removed: item.clothing_item_id === null }));
    return { ...row, items, missing: items.some(item => item.category === 'Shoes' && !item.removed) ? [] : ['Shoes'] };
  });
}

type OutfitsContextValue = {
  saved: SavedOutfit[]; loading: boolean; error: string; refresh: () => Promise<void>;
  save: (outfit: Outfit, favorite?: boolean) => Promise<void>; toggleFavorite: (outfit: Outfit) => Promise<void>; remove: (outfit: SavedOutfit) => Promise<void>;
  planned: Record<string, string>; plan: (date: string, outfitId: string) => void;
};
const OutfitsContext = createContext<OutfitsContextValue | null>(null);

export function OutfitsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [saved, setSaved] = useState<SavedOutfit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++requestNumber.current;
    try {
      const result = await fetchSaved(userId);
      if (request === requestNumber.current) { setSaved(result); setError(''); }
    } catch (failure) {
      if (request === requestNumber.current) setError(failure instanceof Error ? failure.message : 'Could not load saved outfits.');
      throw failure;
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const request = ++requestNumber.current;
    let active = true;
    void fetchSaved(userId).then(result => {
      if (active && request === requestNumber.current) { setSaved(result); setError(''); }
    }).catch(failure => {
      if (active && request === requestNumber.current) setError(failure instanceof Error ? failure.message : 'Could not load saved outfits.');
    }).finally(() => { if (active && request === requestNumber.current) setLoading(false); });
    return () => { active = false; };
  }, [userId]);

  async function save(outfit: Outfit, favorite = false) {
    const { error: failure } = await client().rpc('save_outfit', {
      p_item_ids: outfit.items.map(item => item.id), p_name: outfit.name,
      p_style: outfit.style, p_occasion: outfit.occasion, p_rationale: outfit.rationale, p_favorite: favorite,
    });
    if (failure) throw new Error(failure.message);
    await refresh();
  }

  async function toggleFavorite(outfit: Outfit) {
    const existing = saved.find(item => item.signature === outfit.signature);
    if (!existing) { await save(outfit, true); return; }
    const { error: failure } = await client().from('outfits').update({ favorite: !existing.favorite }).eq('id', existing.id).select('id').single();
    if (failure) throw new Error(failure.message);
    await refresh();
  }

  async function remove(outfit: SavedOutfit) {
    const { error: failure } = await client().from('outfits').delete().eq('id', outfit.id).select('id').single();
    if (failure) throw new Error(failure.message);
    setAssignments(current => Object.fromEntries(Object.entries(current).filter(([, id]) => id !== outfit.id)));
    await refresh();
  }

  const savedIds = new Set(saved.map(outfit => outfit.id));
  const planned = Object.fromEntries(Object.entries(assignments).filter(([, id]) => savedIds.has(id)));
  return <OutfitsContext.Provider value={{ saved, loading, error, refresh, save, toggleFavorite, remove, planned, plan: (date, outfitId) => setAssignments(current => ({ ...current, [date]: outfitId })) }}>{children}</OutfitsContext.Provider>;
}

export function useOutfits() {
  const context = useContext(OutfitsContext);
  if (!context) throw new Error('OutfitsProvider is missing');
  return context;
}
