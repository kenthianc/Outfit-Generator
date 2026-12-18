import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, colors, GarmentCard, Header, Screen, ui } from '../components/ui';
import { garments } from '../lib/demo';

const categories = ['All', 'Tops', 'Bottoms', 'Shoes', 'Outerwear', 'Accessories'];

export default function Wardrobe() {
  const params = useLocalSearchParams<{ item?: string }>();
  const router = useRouter();
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const selected = garments.find(item => item.id === params.item);
  const [adding, setAdding] = useState(false);
  const closeModal = () => { router.setParams({ item: undefined }); setAdding(false); };
  const filtered = garments.filter(item => (category === 'All' || item.category === category) && `${item.name} ${item.color} ${item.category}`.toLowerCase().includes(query.toLowerCase().trim()));

  return <Screen>
    <Header eyebrow="YOUR COLLECTION" title="My wardrobe" description="A little more outfit inspiration from every piece." />
    <View style={s.search}><Ionicons name="search-outline" size={20} color={colors.muted} /><TextInput value={query} onChangeText={setQuery} placeholder="Search clothes, colors…" placeholderTextColor={colors.muted} style={s.input} accessibilityLabel="Search wardrobe" /></View>
    <View style={ui.row}>{categories.map(label => <Chip key={label} label={label} selected={category === label} onPress={() => setCategory(label)} />)}</View>
    <View style={ui.section}><Text style={ui.small}>{filtered.length} {filtered.length === 1 ? 'item' : 'items'}</Text><Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={s.add}><Ionicons name="add" size={18} color="#fff" /><Text style={s.addText}>Add item</Text></Pressable></View>
    <View style={s.grid}>{filtered.map(item => <View key={item.id} style={s.cell}><GarmentCard item={item} onPress={() => router.setParams({ item: item.id })} /></View>)}</View>
    {!filtered.length && <View style={ui.panel}><Text style={ui.sectionTitle}>No matching pieces</Text><Text style={ui.body}>Try another category or search term.</Text><Button label="Clear filters" secondary onPress={() => { setCategory('All'); setQuery(''); }} /></View>}
    <Modal transparent visible={Boolean(selected) || adding} animationType="fade" onRequestClose={closeModal}><View style={s.overlay}><View style={s.modal}>
      {selected ? <><Image source={selected.image} style={s.detailImage} /><Text style={ui.sectionTitle}>{selected.name}</Text><Text style={ui.body}>{selected.category} · {selected.color}</Text><Text style={ui.small}>Sample item · Photo details and editing arrive in Phase 3.</Text></> : <><Ionicons name="camera-outline" size={38} color={colors.olive} /><Text style={ui.sectionTitle}>Add a clothing item</Text><Text style={ui.body}>Camera and gallery uploads, background removal and editable details will be available in Phase 3.</Text></>}
      <Button label="Close" onPress={closeModal} />
    </View></View></Modal>
  </Screen>;
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 13, paddingHorizontal: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, minHeight: 50 },
  input: { flex: 1, minHeight: 48, fontSize: 15, color: colors.ink },
  add: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.olive, padding: 10, borderRadius: 12 },
  addText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '48%', flexGrow: 0 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#25282081', padding: 24 },
  modal: { width: '100%', maxWidth: 400, padding: 20, borderRadius: 22, backgroundColor: colors.background, gap: 15 },
  detailImage: { width: '100%', aspectRatio: 1.3, borderRadius: 13 },
});
