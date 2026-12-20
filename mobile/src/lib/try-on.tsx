import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import type { ImagePickerAsset } from 'expo-image-picker';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { imageBytes, type ClothingItem } from './wardrobe';

export type PersonalPhoto = { id: string; name: string; user_id: string; status: 'uploading' | 'ready' | 'deleting'; image_path: string; imageUri?: string };
export type TryOnResult = { id: string; personal_photo_id: string; outfit_id: string | null; item_ids: string[]; item_snapshot: { id: string; name: string; category: string }[]; status: 'queued' | 'processing' | 'ready' | 'failed' | 'deleting'; processing_error: string | null; completed_steps: number; saved: boolean; image_path: string; imageUri?: string; created_at: string };
type TryOnConfig = { available: boolean; provider: string; cost_per_preview: number; categories: string[]; max_items: number; message: string | null };

export function tryOnSlot(item: ClothingItem): 'top' | 'bottom' | 'one-piece' | 'layer' | null {
  if (item.image_status === 'uploading' || item.image_status === 'deleting') return null;
  if (item.category === 'Tops') return 'top';
  if (item.category === 'Bottoms') return 'bottom';
  if (item.category === 'One-piece') return 'one-piece';
  if (item.category === 'Outerwear' || (item.category === 'Formalwear' && (!/(suit|tuxedo)/i.test(item.name) || /(jacket|blazer)/i.test(item.name)))) return 'layer';
  return null;
}

function client() {
  if (!supabase) throw new Error('Supabase is unavailable.');
  return supabase;
}

async function signedImages<T extends {image_path: string; imageUri?: string}>(rows: T[], bucket: string): Promise<T[]> {
  const urls = new Map<string, string>();
  for (let start = 0; start < rows.length; start += 100) {
    const { data, error } = await client().storage.from(bucket).createSignedUrls(rows.slice(start, start + 100).map(row => row.image_path), 3600);
    if (error) throw new Error(error.message);
    for (const entry of data ?? []) if (entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
  }
  return rows.map(row => ({ ...row, imageUri: urls.get(row.image_path) }));
}

async function readLibrary(userId: string) {
  const photos: PersonalPhoto[] = [];
  const results: TryOnResult[] = [];
  for (let start = 0; ; start += 100) {
    const { data, error } = await client().from('personal_photos').select('id,name,user_id,status,image_path').eq('user_id', userId).order('created_at', { ascending: false }).order('id').range(start, start + 99);
    if (error) throw new Error(error.message);
    photos.push(...data as PersonalPhoto[]);
    if (data.length < 100) break;
  }
  for (let start = 0; ; start += 100) {
    const { data, error } = await client().from('try_on_results').select('id,personal_photo_id,outfit_id,item_ids,item_snapshot,status,processing_error,completed_steps,saved,image_path,created_at').eq('user_id', userId).order('created_at', { ascending: false }).order('id').range(start, start + 99);
    if (error) throw new Error(error.message);
    results.push(...data as TryOnResult[]);
    if (data.length < 100) break;
  }
  const [readyPhotos, readyResults] = await Promise.all([signedImages(photos.filter(photo => photo.status === 'ready'), 'personal-photos'), signedImages(results.filter(result => result.status === 'ready'), 'try-on-results')]);
  const photoUrls = new Map(readyPhotos.map(photo => [photo.id, photo.imageUri]));
  const resultUrls = new Map(readyResults.map(result => [result.id, result.imageUri]));
  return { photos: photos.map(photo => ({ ...photo, imageUri: photoUrls.get(photo.id) })), results: results.map(result => ({ ...result, imageUri: resultUrls.get(result.id) })) };
}

async function readConfig(): Promise<TryOnConfig> {
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Try-on service is not configured.');
  const response = await fetch(`${api}/v1/try-on/config`);
  if (!response.ok) throw new Error('Could not connect to the try-on service.');
  return response.json();
}

async function requestTryOn(path: string, body?: object) {
  const { data: { session }, error } = await client().auth.refreshSession();
  if (error || !session) throw new Error('Sign in again before generating a preview.');
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) throw new Error('Try-on service is not configured.');
  const response = await fetch(`${api}/v1/try-on${path}`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Unable to start the preview.');
}

async function deleteResult(result: Pick<TryOnResult, 'id' | 'image_path'>) {
  const { error: markError } = await client().from('try_on_results').update({ status: 'deleting', processing_token: null }).eq('id', result.id).select('id').single();
  if (markError) throw new Error(markError.message);
  const { error: filesError } = await client().storage.from('try-on-results').remove([result.image_path]);
  if (filesError) throw new Error(filesError.message);
  const { error } = await client().from('try_on_results').delete().eq('id', result.id).select('id').single();
  if (error) throw new Error(error.message);
}

async function deletePhoto(photo: Pick<PersonalPhoto, 'id' | 'image_path'>) {
  const { error: markError } = await client().from('personal_photos').update({ status: 'deleting' }).eq('id', photo.id).select('id').single();
  if (markError) throw new Error(markError.message);
  for (;;) {
    const { data, error } = await client().from('try_on_results').select('id,image_path').eq('personal_photo_id', photo.id).limit(100);
    if (error) throw new Error(error.message);
    if (!data.length) break;
    for (const result of data) await deleteResult(result);
  }
  const { error: filesError } = await client().storage.from('personal-photos').remove([photo.image_path]);
  if (filesError) throw new Error(filesError.message);
  const { error } = await client().from('personal_photos').delete().eq('id', photo.id).select('id').single();
  if (error) throw new Error(error.message);
}

export async function deleteTryOnForAccount(userId: string) {
  for (;;) {
    const { data, error } = await client().from('personal_photos').select('id,image_path').eq('user_id', userId).limit(100);
    if (error) throw new Error(error.message);
    if (!data.length) break;
    for (const photo of data) await deletePhoto(photo);
  }
}

type TryOnStore = {
  photos: PersonalPhoto[]; results: TryOnResult[]; config: TryOnConfig | null; loading: boolean; error: string; refresh: () => Promise<void>;
  upload: (id: string, name: string, asset: ImagePickerAsset) => Promise<void>; rename: (id: string, name: string) => Promise<void>;
  removePhoto: (photo: PersonalPhoto) => Promise<void>; removeResult: (result: TryOnResult) => Promise<void>; saveResult: (result: TryOnResult) => Promise<void>;
  generate: (id: string, photoId: string, itemIds: string[], outfitId?: string) => Promise<void>; retry: (id: string) => Promise<void>;
};
const TryOnContext = createContext<TryOnStore | null>(null);

export function TryOnProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [photos, setPhotos] = useState<PersonalPhoto[]>([]);
  const [results, setResults] = useState<TryOnResult[]>([]);
  const [config, setConfig] = useState<TryOnConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++requestNumber.current;
    const [library, configuration] = await Promise.allSettled([readLibrary(userId), readConfig()]);
    if (request !== requestNumber.current) return;
    if (library.status === 'fulfilled') { setPhotos(library.value.photos); setResults(library.value.results); setError(''); }
    else setError(library.reason instanceof Error ? library.reason.message : 'Could not load your preview library.');
    setConfig(configuration.status === 'fulfilled' ? configuration.value : null);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const request = ++requestNumber.current;
    void Promise.allSettled([readLibrary(userId), readConfig()]).then(([library, configuration]) => {
      if (!active || request !== requestNumber.current) return;
      if (library.status === 'fulfilled') { setPhotos(library.value.photos); setResults(library.value.results); setError(''); }
      else setError('Could not load your preview library.');
      setConfig(configuration.status === 'fulfilled' ? configuration.value : null); setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 45 * 60 * 1000);
    return () => { listener.remove(); clearInterval(timer); };
  }, [userId, refresh]);
  const running = results.some(result => result.status === 'queued' || result.status === 'processing');
  useEffect(() => { if (!running) return; const timer = setInterval(() => { void refresh(); }, 4000); return () => clearInterval(timer); }, [running, refresh]);

  async function upload(id: string, name: string, asset: ImagePickerAsset) {
    if (!userId) throw new Error('Sign in before storing a photo.');
    try {
      const { data: existing, error: readError } = await client().from('personal_photos').select('*').eq('id', id).maybeSingle();
      if (readError) throw new Error(readError.message);
      const { data, error: rowError } = existing ? await client().from('personal_photos').update({ name }).eq('id', id).eq('status', 'uploading').select('*').single() : await client().from('personal_photos').insert({ id, name, user_id: userId }).select('*').single();
      if (rowError) throw new Error(rowError.message);
      const { error: fileError } = await client().storage.from('personal-photos').upload(data.image_path, await imageBytes(asset), { contentType: 'image/jpeg', upsert: true });
      if (fileError) throw new Error(fileError.message);
      const { error: updateError } = await client().from('personal_photos').update({ status: 'ready' }).eq('id', id).eq('status', 'uploading').select('id').single();
      if (updateError) throw new Error(updateError.message);
    } finally { await refresh(); }
  }

  async function rename(id: string, name: string) {
    const { error } = await client().from('personal_photos').update({ name }).eq('id', id).select('id').single();
    if (error) throw new Error(error.message);
    await refresh();
  }
  async function removePhoto(photo: PersonalPhoto) { try { await deletePhoto(photo); } finally { await refresh(); } }
  async function removeResult(result: TryOnResult) { try { await deleteResult(result); } finally { await refresh(); } }
  async function saveResult(result: TryOnResult) {
    const { error } = await client().from('try_on_results').update({ saved: !result.saved }).eq('id', result.id).eq('status', 'ready').select('id').single();
    if (error) throw new Error(error.message);
    await refresh();
  }
  async function generate(id: string, photoId: string, itemIds: string[], outfitId?: string) {
    try { await requestTryOn('', { id, photo_id: photoId, item_ids: itemIds, outfit_id: outfitId ?? null }); } finally { await refresh(); }
  }
  async function retry(id: string) { try { await requestTryOn(`/${id}/retry`); } finally { await refresh(); } }

  return <TryOnContext.Provider value={{ photos, results, config, loading, error, refresh, upload, rename, removePhoto, removeResult, saveResult, generate, retry }}>{children}</TryOnContext.Provider>;
}
export function newPhotoId() { return randomUUID(); }
export function useTryOn() {
  const context = useContext(TryOnContext);
  if (!context) throw new Error('TryOnProvider is missing');
  return context;
}
