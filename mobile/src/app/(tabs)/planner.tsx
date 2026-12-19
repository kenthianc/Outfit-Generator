import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, colors, Header, OutfitCard, Screen, Section, ui } from '../../components/ui';
import { useOutfits } from '../../lib/outfits';
import { useWardrobe } from '../../lib/wardrobe';
import { useRouter } from 'expo-router';

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function Planner() {
  const [start] = useState(() => new Date());
  const [selected, setSelected] = useState(localDateKey(start));
  const { planned, plan, saved: allSaved } = useOutfits();
  const { items } = useWardrobe();
  const saved = allSaved.filter(outfit => outfit.items.every(piece => items.some(item => item.id === piece.id && item.image_status !== "deleting")));
  const router = useRouter();
  const dates = Array.from({ length: 7 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  const current = saved.find(outfit => outfit.id === planned[selected]);
  const selectedDate = dates.find(date => localDateKey(date) === selected);

  return <Screen>
    <Header eyebrow="DRESS WITH INTENTION" title="Outfit planner" description="Plan the week ahead, one look at a time." />
    <View style={ui.panel}><Text style={ui.sectionTitle}>{start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text><View style={s.days}>{dates.map(date => { const key = localDateKey(date); const active = key === selected; return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setSelected(key)} style={[s.day, active && { backgroundColor: colors.olive }]}><Text style={[ui.small, active && { color: '#fff' }]}>{date.toLocaleDateString('en', { weekday: 'short' })}</Text><Text style={[s.number, active && { color: '#fff' }]}>{date.getDate()}</Text><View style={[s.dot, { backgroundColor: planned[key] ? (active ? '#fff' : colors.olive) : 'transparent' }]} /></Pressable>; })}</View></View>
    <Section title={selectedDate?.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) ?? 'Selected day'} />
    {current ? <OutfitCard outfit={current} /> : <View style={ui.panel}><Text style={ui.sectionTitle}>Nothing planned yet</Text><Text style={ui.body}>Assign a saved look to make getting dressed a little easier.</Text></View>}
    <Section title="Choose a saved look" />
    {saved.length ? saved.map(outfit => <View key={outfit.id} style={ui.panel}><Text style={ui.sectionTitle}>{outfit.name}</Text><Button label={current?.id === outfit.id ? 'Already planned' : 'Plan this outfit'} secondary onPress={() => plan(selected, outfit.id)} /></View>) : <View style={ui.panel}><Text style={ui.body}>Save an outfit in the studio to start planning.</Text><Button label="Explore outfits" icon="sparkles-outline" onPress={() => router.push('/studio')} /></View>}
    <Text style={ui.small}>Planner preview · Assigning saved looks lasts for this session. Persistent scheduling arrives in Phase 8.</Text>
  </Screen>;
}

const s = StyleSheet.create({
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, backgroundColor: colors.background },
  number: { fontSize: 17, color: colors.ink, fontWeight: '600' },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
