import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, colors, ClothingCard, Screen, Section, ui } from '../../components/ui';
import { outfitCover } from '../../lib/demo';
import { usePreview } from '../../lib/preview-store';
import { useWardrobe } from '../../lib/wardrobe';

export default function Home() {
  const router = useRouter();
  const { favorites, planned } = usePreview();
  const { items } = useWardrobe();
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return <Screen>
    <View style={s.brandRow}><View style={s.brand}><View style={s.brandIcon}><Ionicons name="shirt-outline" size={19} color="#fff" /></View><Text style={s.brandName}>Outfit Generator</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Open profile" onPress={() => router.push('/profile')} style={ui.iconButton}><Ionicons name="person-outline" size={19} color={colors.olive} /></Pressable></View>
    <View style={{ gap: 7 }}><Text style={ui.eyebrow}>{date.toUpperCase()}</Text><Text style={ui.title}>Good looks start here.</Text><Text style={ui.body}>Make more of the clothes you already own.</Text></View>
    <View style={s.hero}><Image source={outfitCover} style={s.heroImage} accessibilityLabel="Ivory tee, olive trousers and white sneakers" /><View style={s.heroContent}><Text style={s.heroLabel}>TODAY’S LOOK · SAMPLE</Text><Text style={s.heroTitle}>The everyday edit</Text><Text style={s.heroBody}>Easy layers, earthy tones, everyday confidence.</Text><Button label="Explore outfit studio" icon="sparkles-outline" onPress={() => router.push('/studio')} /></View></View>
    <View style={s.stats}>{[
      { label: 'Wardrobe items', value: items.length, open: () => router.push('/wardrobe') },
      { label: 'Saved looks', value: favorites.length, open: () => router.push({ pathname: '/studio', params: { mode: 'Saved' } }) },
      { label: 'Planned', value: Object.keys(planned).length, open: () => router.push('/planner') },
    ].map(stat => <Pressable key={stat.label} accessibilityRole="button" onPress={stat.open} style={s.stat}><Text style={s.statNumber}>{stat.value}</Text><Text style={ui.small}>{stat.label}</Text></Pressable>)}</View>
    <Section title="From your wardrobe" action="View all" onPress={() => router.push('/wardrobe')} />
    {items.length ? <View style={s.grid}>{items.slice(0, 2).map(item => <View key={item.id} style={{ flex: 1 }}><ClothingCard item={item} onPress={() => router.push({ pathname: '/wardrobe', params: { item: item.id } })} /></View>)}</View> : <View style={ui.panel}><Text style={ui.body}>Add clothing photos to start building your digital wardrobe.</Text><Button label="Open wardrobe" secondary onPress={() => router.push('/wardrobe')} /></View>}
  </Screen>;
}

const s = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandIcon: { width: 34, height: 34, backgroundColor: colors.olive, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 15, fontWeight: '700', color: colors.ink, letterSpacing: -0.4 },
  hero: { backgroundColor: colors.cream, borderRadius: 20, overflow: 'hidden' },
  heroImage: { width: '100%', height: 240, resizeMode: 'cover' },
  heroContent: { padding: 17, gap: 10 },
  heroLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: colors.olive },
  heroTitle: { fontSize: 28, color: colors.ink, fontFamily: 'serif', letterSpacing: -0.7 },
  heroBody: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12, gap: 6 },
  statNumber: { fontSize: 25, color: colors.olive, fontWeight: '500', fontFamily: 'serif' },
  grid: { flexDirection: 'row', gap: 12 },
});
