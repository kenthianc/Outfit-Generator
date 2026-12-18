import 'react-native-url-polyfill/auto';
import { createClient, processLock } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Small encrypted chunks keep native sessions compatible with older Keychain limits.
type StoredChunks = { generation: string; count: number };
const nativeStorage = {
  async getItem(name: string) {
    const manifest = await SecureStore.getItemAsync(name);
    if (!manifest) return null;
    const { generation, count } = JSON.parse(manifest) as StoredChunks;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${name}.${generation}.${i}`)));
    return parts.some(part => part === null) ? null : parts.join('');
  },
  async setItem(name: string, value: string) {
    const previous = await SecureStore.getItemAsync(name);
    const generation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const parts = value.match(/[\s\S]{1,400}/gu) ?? [''];
    try {
      for (const [index, part] of parts.entries()) {
        await SecureStore.setItemAsync(`${name}.${generation}.${index}`, part);
      }
      await SecureStore.setItemAsync(name, JSON.stringify({ generation, count: parts.length }));
    } catch (error) {
      await removeChunks(name, { generation, count: parts.length });
      throw error;
    }
    if (previous) await removeChunks(name, JSON.parse(previous) as StoredChunks);
  },
  async removeItem(name: string) {
    const manifest = await SecureStore.getItemAsync(name);
    await SecureStore.deleteItemAsync(name);
    if (manifest) await removeChunks(name, JSON.parse(manifest) as StoredChunks);
  },
};

async function removeChunks(name: string, { generation, count }: StoredChunks) {
  await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${name}.${generation}.${i}`)));
}

export const supabase = url && key ? createClient(url, key, {
  auth: {
    ...(Platform.OS === 'web' ? {} : { storage: nativeStorage }),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    lock: processLock,
  },
}) : null;
