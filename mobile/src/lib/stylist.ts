import { supabase } from './supabase';
import type { Outfit } from './outfits';

export type StylistAdvice = {
  advice: string[];
  outfits: Outfit[];
  palettes: { colors: { name: string; swatch: string }[]; outfit_signature: string; description: string }[];
  preferred_styles: string[];
  preferred_colors: string[];
  likes: number;
  dislikes: number;
  favorites: number;
  wardrobe_count: number;
};

export async function getStyleAdvice(style: string | null, occasion: string | null, focus: 'outfits' | 'colors'): Promise<StylistAdvice> {
  if (!supabase) throw new Error('Supabase is unavailable.');
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) throw new Error('Sign in to get style advice.');
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Style assistant is not configured.');
  const response = await fetch(`${api}/v1/stylist`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ style, occasion, focus }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Unable to get advice. Try again.');
  return result as StylistAdvice;
}
