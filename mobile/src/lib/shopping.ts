import { supabase } from './supabase';
import type { Outfit } from './outfits';

export type CurrencyTotal = { currency: string; item_count: number; missing_price_count: number; total: string; month_total?: string; month_missing_price_count?: number };
export type PurchaseRecord = { source_item_id: string; clothing_item_id: string | null; name: string; price: string | null; currency: string; purchased_at: string };
export type ShoppingSummary = { purchases: CurrencyTotal[]; wishlist: CurrencyTotal[]; recent: PurchaseRecord[] };
export type ShoppingAssessment = {
  item_id: string; item_name: string; currency: string; price: string | null; price_per_combination: string | null; advice: string;
  stats: { candidate_count: number; coordinated_count: number; unknown_color_count: number; compatible_item_ids: string[]; score: number };
  duplicate_count: number; duplicates: { id: string; name: string; category: string; color: string; score: number; reasons: string[] }[];
  photo_checked: number; photo_candidates: number; outfits: Outfit[]; message: string | null;
};

export function formatMoney(currency: string, amount: string | number) {
  const [whole, cents = ''] = String(amount).split('.');
  return `${currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents.padEnd(2, '0')}`;
}

export async function readShoppingSummary(): Promise<ShoppingSummary> {
  if (!supabase) throw new Error('Supabase is unavailable.');
  const { data, error } = await supabase.rpc('shopping_summary');
  if (error) throw new Error(error.message);
  return data as ShoppingSummary;
}

export async function removeArchivedPurchase(sourceId: string) {
  if (!supabase) throw new Error('Supabase is unavailable.');
  const { error } = await supabase.from('shopping_purchases').delete().eq('source_item_id', sourceId).is('clothing_item_id', null).select('source_item_id').single();
  if (error) throw new Error(error.message);
}

export async function assessPurchase(itemId: string): Promise<ShoppingAssessment> {
  if (!supabase) throw new Error('Supabase is unavailable.');
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) throw new Error('Sign in to assess a purchase.');
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Shopping assistant is not configured.');
  const response = await fetch(`${api}/v1/shopping/compare`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prospective_id: itemId }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Could not assess this purchase.');
  return result as ShoppingAssessment;
}
