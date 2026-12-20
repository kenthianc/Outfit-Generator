import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { randomUUID } from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { AppState, Platform } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import { supabase } from './supabase';
import { useAuth } from './auth';

export const clothingCategories = ['Tops', 'Bottoms', 'Shoes', 'Outerwear', 'Accessories', 'Formalwear', 'One-piece', 'Uncategorized'] as const;
export type ClothingCategory = typeof clothingCategories[number];
export type ClothingFields = { name: string; category: ClothingCategory; color: string; swatch: string; brand: string; size: string; material: string; styles: string[]; occasions: string[] };
export type ClothingItem = ClothingFields & {
  id: string; user_id: string; ownership: 'owned' | 'prospective'; product_url: string; price: number | null; currency: string; shopping_notes: string; purchased_at: string | null; image_status: 'uploading' | 'pending' | 'processing' | 'ready' | 'failed' | 'deleting';
  original_image_path: string; processed_image_path: string; thumbnail_path: string; processing_error: string | null;
  processing_started_at: string | null; created_at: string; imageUri?: string; originalUri?: string; processedUri?: string;
};

export type ShoppingFields = Pick<ClothingItem, 'product_url' | 'price' | 'currency' | 'shopping_notes'>;

export const emptyFields: ClothingFields = { name: '', category: 'Uncategorized', color: '', swatch: '#858585', brand: '', size: '', material: '', styles: [], occasions: [] };
const bucket = 'wardrobe';

function client() {
  if (!supabase) throw new Error('Supabase is unavailable.');
  return supabase;
}

export function newClothingId() { return randomUUID(); }

export async function imageBytes(asset: ImagePickerAsset) {
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    if (Math.max(asset.width, asset.height) > 1200) context.resize(asset.width >= asset.height ? { width: 1200 } : { height: 1200 });
    const rendered = await context.renderAsync();
    try {
      const { uri } = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
      try {
        const bytes = Platform.OS === 'web' ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
        if (bytes.byteLength > 6 * 1024 * 1024) throw new Error('Choose a photo smaller than 6 MB.');
        return bytes;
      } finally {
        // Only the generated JPEG is temporary; preserve the selected original.
        if (uri !== asset.uri) {
          if (Platform.OS === 'web' && uri.startsWith('blob:')) URL.revokeObjectURL(uri);
          else if (Platform.OS !== 'web') {
            try { new File(uri).delete(); } catch { /* Cache cleanup is best effort. */ }
          }
        }
      }
    } finally { rendered.release(); }
  } finally { context.release(); }
}

async function fetchItems(userId: string): Promise<ClothingItem[]> {
  const rows: ClothingItem[] = [];
  const pageSize = 100;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client().from('clothing_items').select('id,user_id,ownership,name,category,color,swatch,brand,size,material,styles,occasions,product_url,price,currency,shopping_notes,purchased_at,image_status,original_image_path,processed_image_path,thumbnail_path,processing_error,processing_started_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).order('id').range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data as ClothingItem[]);
    if (data.length < pageSize) break;
  }
  const paths = rows.flatMap(item => item.image_status === 'ready' ? [item.original_image_path, item.processed_image_path, item.thumbnail_path] : item.image_status === 'uploading' || item.image_status === 'deleting' ? [] : [item.original_image_path]);
  const signed = new Map<string, string>();
  for (let start = 0; start < paths.length; start += 100) {
    const { data, error } = await client().storage.from(bucket).createSignedUrls(paths.slice(start, start + 100), 3600);
    if (error) throw error;
    for (const entry of data ?? []) if (entry.path && entry.signedUrl) signed.set(entry.path, entry.signedUrl);
  }
  return rows.map(item => ({ ...item, originalUri: signed.get(item.original_image_path), processedUri: signed.get(item.processed_image_path), imageUri: signed.get(item.thumbnail_path) ?? signed.get(item.original_image_path) }));
}

async function uploadPhoto(item: ClothingItem, asset: ImagePickerAsset) {
  const bytes = await imageBytes(asset);
  const { error } = await client().storage.from(bucket).upload(item.original_image_path, bytes, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
  const { error: stateError } = await client().from('clothing_items').update({ image_status: 'pending', processing_error: null }).eq('id', item.id).eq('image_status', 'uploading').select('id').single();
  if (stateError) throw stateError;
}

async function processPhoto(id: string) {
  const { data: { session }, error } = await client().auth.getSession();
  if (error || !session) throw new Error('Sign in to process your photo.');
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Image processing service is not configured.');
  const response = await fetch(`${api}/v1/wardrobe/${id}/process`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.detail ?? 'Processing failed. Try again.');
}

export async function deleteClothing(item: Pick<ClothingItem, 'id' | 'original_image_path' | 'processed_image_path' | 'thumbnail_path'>) {
  const { error: markError } = await client().from('clothing_items').update({ image_status: 'deleting', processing_token: null }).eq('id', item.id).select('id').single();
  if (markError) throw markError;
  const { error: storageError } = await client().storage.from(bucket).remove([item.original_image_path, item.processed_image_path, item.thumbnail_path]);
  if (storageError) throw storageError;
  const { error } = await client().from('clothing_items').delete().eq('id', item.id).select('id').single();
  if (error) throw error;
}

export async function deleteWardrobeForAccount(userId: string) {
  for (;;) {
    const { data, error } = await client().from('clothing_items').select('id, original_image_path, processed_image_path, thumbnail_path').eq('user_id', userId).limit(100);
    if (error) throw error;
    if (!data.length) break;
    for (const item of data) await deleteClothing(item);
  }
}

type WardrobeContextValue = {
  items: ClothingItem[]; wishlist: ClothingItem[]; loading: boolean; error: string; refresh: () => Promise<void>;
  save: (id: string, fields: ClothingFields, asset?: ImagePickerAsset, shopping?: ShoppingFields) => Promise<void>;
  purchase: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>; remove: (item: ClothingItem) => Promise<void>;
};
const WardrobeContext = createContext<WardrobeContextValue | null>(null);

export function WardrobeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestNumber = useRef(0);
  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++requestNumber.current;
    try {
      const result = await fetchItems(userId);
      if (request === requestNumber.current) { setItems(result); setError(''); }
    } catch (failure) {
      if (request === requestNumber.current) setError(failure instanceof Error ? failure.message : 'Could not load wardrobe.');
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const request = ++requestNumber.current;
    void fetchItems(userId).then(result => { if (request === requestNumber.current) { setItems(result); setError(''); } })
      .catch(failure => { if (request === requestNumber.current) setError(failure instanceof Error ? failure.message : 'Could not load wardrobe.'); })
      .finally(() => { if (request === requestNumber.current) setLoading(false); });
    return () => { requestNumber.current += 1; };
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 45 * 60 * 1000);
    return () => { listener.remove(); clearInterval(timer); };
  }, [userId, refresh]);
  const processing = items.some(item => item.image_status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => { void refresh(); }, 5000);
    return () => clearInterval(timer);
  }, [processing, refresh]);

  async function retry(id: string) {
    try { await processPhoto(id); }
    finally { await refresh(); }
  }

  async function save(id: string, fields: ClothingFields, asset?: ImagePickerAsset, shopping?: ShoppingFields) {
    if (!userId) throw new Error('Sign in before saving an item.');
    const { data: existing, error: readError } = await client().from('clothing_items').select('*').eq('id', id).maybeSingle();
    if (readError) throw readError;
    const { data, error: saveError } = existing
      ? await client().from('clothing_items').update({ ...fields, ...shopping }).eq('id', id).select('*').single()
      : await client().from('clothing_items').insert({ ...fields, ...shopping, ownership: shopping ? 'prospective' : 'owned', id, user_id: userId }).select('*').single();
    if (saveError) throw saveError;
    try {
      if (data.image_status === 'uploading') {
        if (!asset) throw new Error('Choose a photo to finish uploading this item.');
        await uploadPhoto(data as ClothingItem, asset);
        await refresh();
        await retry(id);
      }
    } finally { await refresh(); }
  }

  async function purchase(id: string) {
    const { error } = await client().from('clothing_items').update({ ownership: 'owned', purchased_at: new Date().toISOString() }).eq('id', id).eq('ownership', 'prospective').in('image_status', ['ready', 'pending', 'failed']).select('id').single();
    if (error) throw error;
    await refresh();
  }

  async function remove(item: ClothingItem) {
    try { await deleteClothing(item); }
    finally { await refresh(); }
  }

  return <WardrobeContext.Provider value={{ items: items.filter(item => item.ownership === 'owned'), wishlist: items.filter(item => item.ownership === 'prospective'), loading, error, refresh, save, retry, remove, purchase }}>{children}</WardrobeContext.Provider>;
}

export function useWardrobe() {
  const context = useContext(WardrobeContext);
  if (!context) throw new Error('WardrobeProvider is missing');
  return context;
}
