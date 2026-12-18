import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, colors, ClothingCard, Header, Screen, ui } from '../../components/ui';
import { ClothingEditor } from '../../components/clothing-editor';
import { clothingCategories, newClothingId, useWardrobe } from '../../lib/wardrobe';

export default function Wardrobe() {
  const params = useLocalSearchParams<{ item?: string }>();
  const router = useRouter();
  const { items, loading, error, refresh } = useWardrobe();
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [draftId, setDraftId] = useState<string>();
  const selected = items.find(item => item.id === (draftId ?? params.item));
  const editorId = draftId ?? selected?.id;
  const close = () => { setDraftId(undefined); router.setParams({ item: undefined }); };
  const filtered = items.filter(item => (category === 'All' || item.category === category) && [item.name, item.color, item.category, item.brand, item.size, ...item.styles].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return <Screen>
    <Header eyebrow="YOUR COLLECTION" title="My wardrobe" description="Discover new looks from the clothes you own." />
    <View style={s.search}><Ionicons name="search-outline" size={20} color={colors.muted} /><TextInput value={query} onChangeText={setQuery} placeholder="Search clothes, colors, brands…" placeholderTextColor={colors.muted} style={s.input} accessibilityLabel="Search wardrobe" /></View>
    <View style={ui.row}>{['All', ...clothingCategories].map(label => <Chip key={label} label={label} selected={category === label} onPress={() => setCategory(label)} />)}</View>
    <View style={ui.section}><Text style={ui.small}>{filtered.length} {filtered.length === 1 ? 'item' : 'items'}</Text><View style={ui.row}><Pressable accessibilityLabel="Refresh wardrobe" accessibilityRole="button" onPress={refresh} style={ui.iconButton}><Ionicons name="refresh-outline" size={20} color={colors.olive} /></Pressable><Pressable accessibilityRole="button" onPress={() => setDraftId(newClothingId())} style={s.add}><Ionicons name="add" size={18} color="#fff" /><Text style={s.addText}>Add item</Text></Pressable></View></View>
    {loading && <ActivityIndicator color={colors.olive} />}
    {error ? <View style={ui.panel}><Text style={ui.body}>{error}</Text><Button label="Retry loading" secondary onPress={refresh} /></View> : null}
    <View style={s.grid}>{filtered.map(item => <View key={item.id} style={s.cell}><ClothingCard item={item} onPress={() => router.setParams({ item: item.id })} /></View>)}</View>
    {!loading && !error && !filtered.length && <View style={ui.panel}><Ionicons name="shirt-outline" size={36} color={colors.olive} /><Text style={ui.sectionTitle}>{items.length ? 'No matching pieces' : 'Your closet starts here'}</Text><Text style={ui.body}>{items.length ? 'Try another category or search term.' : 'Add a photo of a garment and we’ll help prepare and organize it.'}</Text><Button label={items.length ? 'Clear filters' : 'Add your first item'} secondary onPress={() => { if (items.length) { setCategory('All'); setQuery(''); } else setDraftId(newClothingId()); }} /></View>}
    {editorId && <ClothingEditor key={editorId} id={editorId} item={selected} onClose={close} />}
  </Screen>;
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 13, paddingHorizontal: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, minHeight: 50 },
  input: { flex: 1, minHeight: 48, fontSize: 15, color: colors.ink },
  add: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.olive, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12 },
  addText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '48%', flexGrow: 0 },
});
