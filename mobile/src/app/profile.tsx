import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Header, Chip, colors, Screen, Section, ui } from '../components/ui';
import { outfitCover, styles } from '../lib/demo';
import { usePreview } from '../lib/preview-store';

const options = [
  { title: 'Account and personal details', icon: 'person-outline', note: 'Registration, login and profile editing arrive in Phase 2.' },
  { title: 'Personal photographs', icon: 'camera-outline', note: 'Manage private full-body photographs for virtual try-on in Phase 5.' },
  { title: 'Shopping wishlist', icon: 'bag-handle-outline', note: 'Save prospective purchases, compare outfits and plan shopping in Phase 6.' },
  { title: 'Personal style assistant', icon: 'chatbubble-ellipses-outline', note: 'Personalized styling advice and recommendations arrive in Phase 7.' },
] as const;

export default function Profile() {
  const { preferences, togglePreference } = usePreview();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [account, setAccount] = useState<'welcome' | 'login' | 'register' | null>(null);
  return <Screen>
    <Header eyebrow="YOUR PERSONAL SPACE" title="My profile" description="Make your wardrobe experience your own." />
    <View style={[ui.panel, s.profile]}><View style={s.avatar}><Ionicons name="person-outline" size={30} color={colors.olive} /></View><View style={{ flex: 1, gap: 4 }}><Text style={ui.sectionTitle}>Your style profile</Text><Text style={ui.body}>Personal preview account</Text></View></View>
    <Section title="Preferred styles" />
    <View style={ui.row}>{styles.map(style => <Chip key={style} label={style} selected={preferences.includes(style)} onPress={() => togglePreference(style)} />)}</View>
    <Section title="My space" />
    <View style={ui.panel}>{options.map(option => <View key={option.title}><Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === option.title }} onPress={() => option.icon === 'person-outline' ? setAccount('welcome') : setExpanded(current => current === option.title ? null : option.title)} style={s.option}><Ionicons name={option.icon} size={21} color={colors.olive} /><Text style={s.optionText}>{option.title}</Text><Ionicons name={option.icon === 'person-outline' ? 'chevron-forward' : expanded === option.title ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} /></Pressable>{expanded === option.title && <Text style={[ui.body, { paddingLeft: 31, paddingBottom: 8 }]}>{option.note}</Text>}</View>)}</View>
    <Text style={ui.small}>Outfit Generator · v0.1.0 · Sample data</Text>
    <Modal visible={account !== null} transparent animationType="fade" onRequestClose={() => setAccount(null)}><View style={s.overlay}><View style={s.accountCard}><ScrollView contentContainerStyle={{ gap: 14 }}>
      {account === 'welcome' ? <><Image source={outfitCover} style={s.cover} /><Text style={ui.title}>Your wardrobe, reimagined.</Text><Text style={ui.body}>Discover your style, plan your looks and make every piece count.</Text><Button label="Sign in preview" onPress={() => setAccount('login')} /><Button label="Create account preview" secondary onPress={() => setAccount('register')} /></> : <>
        <Text style={ui.eyebrow}>ACCOUNT PREVIEW</Text><Text style={ui.title}>{account === 'register' ? 'Create your account' : 'Welcome back'}</Text><Text style={ui.body}>Account access will be connected in Phase 2.</Text>
        {account === 'register' && <><Text style={ui.small}>Name</Text><TextInput editable={false} placeholder="Your name" style={s.field} accessibilityLabel="Name preview" /></>}
        <Text style={ui.small}>Email</Text><TextInput editable={false} placeholder="you@example.com" style={s.field} accessibilityLabel="Email preview" />
        <Text style={ui.small}>Password</Text><TextInput editable={false} placeholder="••••••••" style={s.field} accessibilityLabel="Password preview" />
        <Button label={account === 'register' ? 'View sign in' : 'View registration'} secondary onPress={() => setAccount(account === 'register' ? 'login' : 'register')} />
      </>}
      <Button label="Back to prototype" secondary onPress={() => setAccount(null)} />
    </ScrollView></View></View></Modal>
  </Screen>;
}

const s = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  optionText: { flex: 1, fontWeight: '500', fontSize: 14, color: colors.ink },
  overlay: { flex: 1, backgroundColor: '#25282081', justifyContent: 'center', alignItems: 'center', padding: 24 },
  accountCard: { width: '100%', maxWidth: 420, maxHeight: '92%', borderRadius: 24, padding: 20, backgroundColor: colors.background },
  cover: { width: '100%', height: 180, borderRadius: 14 },
  field: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderColor: colors.line, borderWidth: 1, backgroundColor: colors.paper, color: colors.ink },
});
