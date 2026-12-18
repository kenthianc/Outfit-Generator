import type { ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { garments, type Outfit } from '../lib/demo';
import { usePreview } from '../lib/preview-store';
import type { ClothingItem } from '../lib/wardrobe';

export const colors = { background: '#F9F7F2', paper: '#FFFFFF', ink: '#252820', muted: '#77786D', line: '#E7E3DA', olive: '#414B35', pale: '#E6E9DD', cream: '#F1ECE2' };

export function Screen({ children }: { children: ReactNode }) {
  return <SafeAreaView style={ui.safe} edges={['top', 'left', 'right']}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={ui.page}>{children}</ScrollView></SafeAreaView>;
}

export function Header({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return <View style={ui.header}>{eyebrow && <Text style={ui.eyebrow}>{eyebrow}</Text>}<Text style={ui.title}>{title}</Text>{description && <Text style={ui.body}>{description}</Text>}</View>;
}

export function Section({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return <View style={ui.section}><Text style={ui.sectionTitle}>{title}</Text>{action && <Pressable onPress={onPress} accessibilityRole="button"><Text style={ui.action}>{action}  →</Text></Pressable>}</View>;
}

export function Button({ label, onPress, icon, secondary = false, disabled = false }: { label: string; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [ui.button, secondary && ui.secondaryButton, (pressed || disabled) && { opacity: disabled ? 0.5 : 0.75 }]}>{icon && <Ionicons name={icon} size={19} color={secondary ? colors.olive : '#fff'} />}<Text style={[ui.buttonText, secondary && { color: colors.olive }]}>{label}</Text></Pressable>;
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[ui.chip, selected && ui.selectedChip]}><Text style={[ui.chipText, selected && { color: '#fff' }]}>{label}</Text></Pressable>;
}

export function ClothingCard({ item, onPress }: { item: ClothingItem; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={ui.garmentCard}>
    {item.imageUri ? <Image source={{ uri: item.imageUri }} style={ui.garmentImage} resizeMode="contain" accessibilityLabel={item.name} /> : <View style={[ui.garmentImage, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="shirt-outline" size={36} color={colors.muted} /></View>}
    <View style={ui.garmentInfo}><Text style={ui.name} numberOfLines={1}>{item.name}</Text><View style={ui.colorRow}><View style={[ui.swatch, { backgroundColor: item.swatch }]} /><Text style={ui.small}>{item.color || 'Color pending'} · {item.category}</Text></View>{item.image_status !== 'ready' && <Text style={ui.small}>{item.image_status === 'uploading' ? 'Upload incomplete' : item.image_status === 'failed' ? 'Processing failed' : item.image_status}</Text>}</View>
  </Pressable>;
}

export function OutfitCard({ outfit }: { outfit: Outfit }) {
  const { favorites, toggleFavorite } = usePreview();
  const selected = favorites.includes(outfit.id);
  return <View style={ui.outfitCard}><View style={ui.outfitImages}>{outfit.items.map(id => { const garment = garments.find(item => item.id === id); return garment && <Image key={id} source={garment.image} style={ui.outfitPiece} accessibilityLabel={garment.name} />; })}</View><View style={ui.outfitBottom}><View style={{ flex: 1 }}><Text style={ui.small}>{outfit.style.toUpperCase()} · {outfit.occasion.toUpperCase()}</Text><Text style={ui.cardTitle}>{outfit.name}</Text><Text style={ui.body}>{outfit.description}</Text></View><Pressable accessibilityLabel={selected ? 'Remove from favorites' : 'Save outfit'} accessibilityRole="button" onPress={() => toggleFavorite(outfit.id)} style={ui.iconButton}><Ionicons name={selected ? 'heart' : 'heart-outline'} color={colors.olive} size={24} /></Pressable></View></View>;
}

export const ui = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 16, paddingBottom: 36, gap: 22 },
  header: { gap: 7 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 2, color: colors.olive },
  title: { fontSize: 35, fontWeight: '500', letterSpacing: -1.7, color: colors.ink, fontFamily: 'serif' },
  body: { fontSize: 14, color: colors.muted, lineHeight: 21 },
  small: { fontSize: 11, color: colors.muted, lineHeight: 16 },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { fontSize: 21, fontWeight: '600', letterSpacing: -0.7, color: colors.ink },
  action: { fontSize: 13, fontWeight: '600', color: colors.olive },
  button: { minHeight: 51, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.olive, paddingHorizontal: 14 },
  buttonText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  secondaryButton: { backgroundColor: colors.pale },
  chip: { backgroundColor: colors.paper, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 24, borderWidth: 1, borderColor: colors.line },
  selectedChip: { backgroundColor: colors.olive, borderColor: colors.olive },
  chipText: { fontSize: 13, color: colors.ink, fontWeight: '500' },
  garmentCard: { borderRadius: 15, overflow: 'hidden', backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  garmentImage: { aspectRatio: 1.11, width: '100%', backgroundColor: colors.cream },
  garmentInfo: { padding: 11, gap: 5 },
  name: { fontSize: 13, fontWeight: '600', color: colors.ink },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#D0CCC4' },
  outfitCard: { overflow: 'hidden', backgroundColor: colors.paper, borderRadius: 17, borderWidth: 1, borderColor: colors.line },
  outfitImages: { flexDirection: 'row', gap: 1, backgroundColor: colors.cream },
  outfitPiece: { flex: 1, width: 0, aspectRatio: 0.85 },
  outfitBottom: { padding: 16, flexDirection: 'row', gap: 9, alignItems: 'flex-start' },
  cardTitle: { fontSize: 21, color: colors.ink, fontFamily: 'serif', marginVertical: 4 },
  iconButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale, borderRadius: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  panel: { backgroundColor: colors.paper, borderRadius: 17, padding: 17, borderWidth: 1, borderColor: colors.line, gap: 12 },
});
