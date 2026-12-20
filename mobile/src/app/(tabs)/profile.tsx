import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, colors, Header, Screen, Section, ui } from '../../components/ui';
import { FormField } from '../../components/form-field';
import { useAuth } from '../../lib/auth';
import { styles } from '../../lib/demo';
import { supabase } from '../../lib/supabase';
import { deleteWardrobeForAccount } from '../../lib/wardrobe';
import { deleteTryOnForAccount } from '../../lib/try-on';
import { PersonalPhotos } from '../../components/personal-photos';

type ProfileData = {
  display_name: string;
  preferred_styles: string[];
  preferred_colors: string[];
  size_preferences: { top?: string; bottom?: string; shoes?: string };
  timezone: string;
};

const options = [
  { title: 'Personal photographs', icon: 'camera-outline', note: '' },
  { title: 'Shopping wishlist', icon: 'bag-handle-outline', note: '' },
  { title: 'Smart shopping assistant', icon: 'cart-outline', note: '' },
  { title: 'Personal style assistant', icon: 'chatbubble-ellipses-outline', note: '' },
] as const;

export default function Profile() {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [colorText, setColorText] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!supabase || !userId) return;
    let active = true;
    void supabase.from('profiles').select('display_name, preferred_styles, preferred_colors, size_preferences, timezone').eq('user_id', userId).single().then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) { setError(failure.message); return; }
      const value = data as ProfileData;
      setProfile(value);
      setColorText(value.preferred_colors.join(', '));
      setError('');
    });
    return () => { active = false; };
  }, [userId, reload]);

  function update<K extends keyof ProfileData>(field: K, value: ProfileData[K]) {
    setProfile(current => current ? { ...current, [field]: value } : current);
    setNotice('');
  }

  async function save() {
    if (!supabase || !profile || !userId || busy) return;
    if (!profile.display_name.trim()) { setError('Enter a display name.'); return; }
    try { new Intl.DateTimeFormat('en', { timeZone: profile.timezone.trim() }).format(); }
    catch { setError('Enter a valid timezone, such as Asia/Manila.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const data = { ...profile, timezone: profile.timezone.trim(), display_name: profile.display_name.trim(), preferred_colors: [...new Set(colorText.split(',').map(color => color.trim()).filter(Boolean))] };
      const { error: failure } = await supabase.from('profiles').update(data).eq('user_id', userId).select('user_id').single();
      if (failure) throw failure;
      setProfile(data); setNotice('Profile saved.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save profile.'); }
    finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase || busy) return;
    setBusy(true); setError('');
    try {
      const { error: failure } = await supabase.auth.signOut({ scope: 'local' });
      if (failure) throw failure;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to sign out.'); }
    finally { setBusy(false); }
  }

  async function deleteAccount() {
    if (!supabase || !userId || busy || confirmation !== 'DELETE') return;
    setBusy(true); setError('');
    try {
      await deleteTryOnForAccount(userId);
      await deleteWardrobeForAccount(userId);
      const { error: failure } = await supabase.rpc('delete_my_account');
      if (failure) throw failure;
      await supabase.auth.signOut({ scope: 'local' });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to delete account.'); }
    finally { setShowDelete(false); setBusy(false); }
  }

  return <Screen>
    <Header eyebrow="YOUR PERSONAL SPACE" title="My profile" description="Make your wardrobe experience your own." />
    <View style={[ui.panel, s.profile]}><View style={s.avatar}><Ionicons name="person-outline" size={30} color={colors.olive} /></View><View style={{ flex: 1, gap: 4 }}><Text style={ui.sectionTitle}>{profile?.display_name || 'Your style profile'}</Text><Text style={ui.body}>{session?.user.email}</Text></View></View>
    {profile ? <>
      <Section title="Personal details" />
      <View style={ui.panel}>
        <FormField label="Display name" value={profile.display_name} maxLength={80} onChangeText={value => update('display_name', value)} editable={!busy} />
        <FormField label="Preferred colors (comma separated)" value={colorText} onChangeText={value => { setColorText(value); setNotice(''); }} placeholder="Ivory, olive, navy" editable={!busy} />
        <FormField label="Calendar timezone" placeholder="Asia/Manila" value={profile.timezone} onChangeText={value => update('timezone', value)} maxLength={100} autoCapitalize="none" editable={!busy} />
        <FormField label="Top size" value={profile.size_preferences.top ?? ''} onChangeText={value => update('size_preferences', { ...profile.size_preferences, top: value })} placeholder="M" editable={!busy} />
        <FormField label="Bottom size" value={profile.size_preferences.bottom ?? ''} onChangeText={value => update('size_preferences', { ...profile.size_preferences, bottom: value })} placeholder="32" editable={!busy} />
        <FormField label="Shoe size" value={profile.size_preferences.shoes ?? ''} onChangeText={value => update('size_preferences', { ...profile.size_preferences, shoes: value })} placeholder="US 9" editable={!busy} />
      </View>
      <Section title="Preferred styles" />
      <View style={ui.row}>{styles.map(style => <Chip key={style} label={style} selected={profile.preferred_styles.includes(style)} onPress={() => { if (!busy) update('preferred_styles', profile.preferred_styles.includes(style) ? profile.preferred_styles.filter(value => value !== style) : [...profile.preferred_styles, style]); }} />)}</View>
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.olive }}>{notice}</Text> : null}
      <Button label={busy ? 'Please wait…' : 'Save profile'} onPress={save} disabled={busy} />
    </> : error ? <Button label="Retry profile" secondary onPress={() => { setError(''); setReload(value => value + 1); }} /> : <ActivityIndicator color={colors.olive} />}
    {error ? <Text accessibilityLiveRegion="polite" style={{ color: '#A33B30' }}>{error}</Text> : null}
    <Section title="My space" />
    <View style={ui.panel}>{options.map(option => <View key={option.title}><Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === option.title }} onPress={() => option.title === 'Shopping wishlist' ? router.push({ pathname: '/wardrobe', params: { view: 'wishlist' } }) : option.title === 'Smart shopping assistant' ? router.push({ pathname: '/wardrobe', params: { view: 'assistant' } }) : option.title === 'Personal style assistant' ? router.push({ pathname: '/studio', params: { mode: 'Stylist' } }) : setExpanded(current => current === option.title ? null : option.title)} style={s.option}><Ionicons name={option.icon} size={21} color={colors.olive} /><Text style={s.optionText}>{option.title}</Text><Ionicons name={expanded === option.title ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} /></Pressable>{expanded === option.title && (option.title === 'Personal photographs' ? <PersonalPhotos /> : <Text style={[ui.body, { paddingLeft: 31, paddingBottom: 8 }]}>{option.note}</Text>)}</View>)}</View>
    <Button label="Sign out" secondary disabled={busy} onPress={signOut} />
    <Pressable accessibilityRole="button" onPress={() => { setConfirmation(''); setShowDelete(true); }} disabled={busy}><Text style={{ color: '#A33B30', textAlign: 'center', padding: 10 }}>Delete my account</Text></Pressable>
    <Text style={ui.small}>Outfit Generator · v1.0.0</Text>
    <Modal visible={showDelete} transparent animationType="fade" onRequestClose={() => { if (!busy) setShowDelete(false); }}><View style={s.overlay}><View style={s.accountCard}><Text style={ui.sectionTitle}>Delete your account?</Text><Text style={ui.body}>Your account, profile, wardrobe, saved outfits, calendar plans, wear history, purchase records, personal photos and generated previews will be permanently removed. Type DELETE to confirm.</Text><FormField label="Confirmation" value={confirmation} onChangeText={setConfirmation} autoCapitalize="characters" /><Button label="Permanently delete account" disabled={confirmation !== 'DELETE' || busy} onPress={deleteAccount} /><Button label="Cancel" secondary disabled={busy} onPress={() => setShowDelete(false)} /></View></View></Modal>
  </Screen>;
}

const s = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  optionText: { flex: 1, fontWeight: '500', fontSize: 14, color: colors.ink },
  overlay: { flex: 1, backgroundColor: '#25282081', justifyContent: 'center', alignItems: 'center', padding: 24 },
  accountCard: { width: '100%', maxWidth: 420, borderRadius: 24, padding: 20, backgroundColor: colors.background, gap: 14 },
});
