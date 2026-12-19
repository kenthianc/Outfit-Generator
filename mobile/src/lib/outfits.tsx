import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export type OutfitPiece = { id: string; name: string; category: string; color: string; swatch: string; removed?: boolean };
export type Outfit = { signature: string; name: string; style: string; occasion: string; rationale: string; items: OutfitPiece[]; missing: string[] };
export type Reaction = 'like' | 'dislike';
export type Feedback = Record<string, Reaction>;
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

async function fetchFeedback(userId: string): Promise<Feedback> {
  const feedback: Feedback = {};
  for (let from = 0; ; from += 100) {
    const { data, error } = await client().from('outfit_feedback').select('signature,reaction').eq('user_id', userId).order('signature').range(from, from + 99);
    if (error) throw error;
    for (const row of data) feedback[row.signature] = row.reaction as Reaction;
    if (data.length < 100) break;
  }
  return feedback;
}

type OutfitsContextValue = {
  feedback: Feedback; react: (itemIds: string[], reaction: Reaction | null) => Promise<void>;
  saved: SavedOutfit[]; loading: boolean; error: string; refresh: () => Promise<void>;
  save: (outfit: Outfit, favorite?: boolean) => Promise<void>; toggleFavorite: (outfit: Outfit) => Promise<void>; remove: (outfit: SavedOutfit) => Promise<void>;
};
const OutfitsContext = createContext<OutfitsContextValue | null>(null);

export function OutfitsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [feedback, setFeedback] = useState<Feedback>({});
  const [saved, setSaved] = useState<SavedOutfit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++requestNumber.current;
    try {
      const [result, reactions] = await Promise.all([fetchSaved(userId), fetchFeedback(userId)]);
      if (request === requestNumber.current) { setSaved(result); setFeedback(reactions); setError(''); }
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
    void Promise.all([fetchSaved(userId), fetchFeedback(userId)]).then(([result, reactions]) => {
      if (active && request === requestNumber.current) { setSaved(result); setFeedback(reactions); setError(''); }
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

  async function react(itemIds: string[], reaction: Reaction | null) {
    const { error: failure } = await client().rpc('set_outfit_feedback', { p_item_ids: itemIds, p_reaction: reaction });
    if (failure) throw new Error(failure.message);
    await refresh();
  }

  async function remove(outfit: SavedOutfit) {
    const { error: failure } = await client().from('outfits').delete().eq('id', outfit.id).select('id').single();
    if (failure) throw new Error(failure.message);
    await refresh();
  }

  return <OutfitsContext.Provider value={{ saved, feedback, react, loading, error, refresh, save, toggleFavorite, remove }}>{children}</OutfitsContext.Provider>;
}

export function useOutfits() {
  const context = useContext(OutfitsContext);
  if (!context) throw new Error('OutfitsProvider is missing');
  return context;
}
