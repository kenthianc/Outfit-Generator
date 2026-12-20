import { useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOutfits, type Outfit, type SavedOutfit } from '../lib/outfits';
import { useWardrobe, type ClothingItem } from '../lib/wardrobe';

export const colors = { background: '#F9F7F2', paper: '#FFFFFF', ink: '#252820', muted: '#66675C', line: '#E7E3DA', olive: '#414B35', pale: '#E6E9DD', cream: '#F1ECE2' };

export function Screen({ children }: { children: ReactNode }) {
  return <SafeAreaView style={ui.safe} edges={['top', 'left', 'right']}><ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={ui.page}>{children}</ScrollView></SafeAreaView>;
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

export function OutfitCard({ outfit, onDelete, onTryOn }: { outfit: Outfit; onDelete?: (outfit: SavedOutfit) => void; onTryOn?: (outfit: Outfit, savedId?: string) => void }) {
  const { saved, save, toggleFavorite, feedback, react } = useOutfits();
  const { items, wishlist } = useWardrobe();
  const reaction = feedback[outfit.signature];
  const canReact = outfit.items.every(piece => [...items, ...wishlist].some(item => item.id === piece.id && !['uploading', 'deleting'].includes(item.image_status)));
  const existing = saved.find(item => item.signature === outfit.signature);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to update this outfit.'); }
    finally { setBusy(false); }
  }
  return <View style={ui.outfitCard}>
    <View style={ui.outfitImages}>{outfit.items.map(piece => {
      const garment = [...items, ...wishlist].find(item => item.id === piece.id && item.image_status !== 'deleting');
      return <View key={piece.id} style={[ui.outfitPiece, { flexBasis: outfit.items.length < 3 ? '50%' : '33.333%' }]}>
        {garment?.imageUri ? <Image source={{ uri: garment.imageUri }} style={ui.pieceImage} resizeMode="contain" accessibilityLabel={piece.name} /> : <View style={[ui.pieceImage, { justifyContent: 'center', alignItems: 'center' }]}><Ionicons name="shirt-outline" color={colors.muted} size={30} /></View>}
        <Text style={ui.pieceName} numberOfLines={1}>{garment?.name ?? piece.name}</Text>
        <Text style={ui.small} numberOfLines={1}>{piece.removed || !garment ? 'Unavailable' : garment.ownership === 'prospective' ? 'Wishlist / ' + garment.category : garment.category}</Text>
      </View>;
    })}</View>
    <View style={ui.outfitBottom}><View style={{ flex: 1, gap: 6 }}><Text style={ui.small}>{outfit.style.toUpperCase()} · {outfit.occasion.toUpperCase()}</Text><Text style={ui.cardTitle}>{outfit.name}</Text><Text style={ui.body}>{outfit.rationale}</Text>{outfit.missing.length > 0 && <Text style={ui.small}>Complete with: {outfit.missing.join(', ')}</Text>}{error ? <Text accessibilityLiveRegion="polite" style={{ color: '#A33B30', fontSize: 13 }}>{error}</Text> : null}
      {(canReact || reaction) && <View style={ui.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Like recommendation" accessibilityState={{ selected: reaction === 'like', disabled: busy || (!canReact && reaction !== 'like') }} disabled={busy || (!canReact && reaction !== 'like')} onPress={() => act(() => react(outfit.items.map(item => item.id), reaction === 'like' ? null : 'like'))} style={[ui.chip, reaction === 'like' && ui.selectedChip]}><Ionicons name={reaction === 'like' ? 'thumbs-up' : 'thumbs-up-outline'} size={18} color={reaction === 'like' ? '#fff' : colors.olive} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Dislike recommendation" accessibilityState={{ selected: reaction === 'dislike', disabled: busy || (!canReact && reaction !== 'dislike') }} disabled={busy || (!canReact && reaction !== 'dislike')} onPress={() => act(() => react(outfit.items.map(item => item.id), reaction === 'dislike' ? null : 'dislike'))} style={[ui.chip, reaction === 'dislike' && ui.selectedChip]}><Ionicons name={reaction === 'dislike' ? 'thumbs-down' : 'thumbs-down-outline'} size={18} color={reaction === 'dislike' ? '#fff' : colors.olive} /></Pressable>
        <Text style={ui.small}>{reaction === 'like' ? 'Liked' : reaction === 'dislike' ? 'Disliked' : 'Rate this look'}</Text>
      </View>}
      {!existing && <Button label={busy ? 'Saving…' : 'Save outfit'} secondary disabled={busy} onPress={() => act(() => save(outfit))} icon="bookmark-outline" />}
      {existing && <View style={ui.section}><Text style={ui.small}>Saved to your looks</Text>{onDelete && <Pressable accessibilityRole="button" onPress={() => onDelete(existing)} disabled={busy}><Text style={{ color: '#A33B30', fontSize: 13 }}>Delete</Text></Pressable>}</View>}
      {onTryOn && <Button label="Try on outfit" icon="body-outline" secondary disabled={busy} onPress={() => onTryOn(outfit, existing?.id)} />}
    </View><Pressable accessibilityLabel={existing?.favorite ? 'Remove from favorites' : 'Add to favorites'} accessibilityRole="button" accessibilityState={{ selected: Boolean(existing?.favorite), disabled: busy }} disabled={busy} onPress={() => act(() => toggleFavorite(outfit))} style={ui.iconButton}><Ionicons name={existing?.favorite ? 'heart' : 'heart-outline'} color={colors.olive} size={24} /></Pressable></View>
  </View>;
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
  chip: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.paper, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 24, borderWidth: 1, borderColor: colors.line },
  selectedChip: { backgroundColor: colors.olive, borderColor: colors.olive },
  chipText: { fontSize: 13, color: colors.ink, fontWeight: '500' },
  garmentCard: { borderRadius: 15, overflow: 'hidden', backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  garmentImage: { aspectRatio: 1.11, width: '100%', backgroundColor: colors.cream },
  garmentInfo: { padding: 11, gap: 5 },
  name: { fontSize: 13, fontWeight: '600', color: colors.ink },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#D0CCC4' },
  outfitCard: { overflow: 'hidden', backgroundColor: colors.paper, borderRadius: 17, borderWidth: 1, borderColor: colors.line },
  outfitImages: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.cream, padding: 6 },
  outfitPiece: { padding: 5, gap: 3 },
  pieceImage: { width: '100%', aspectRatio: 0.95, backgroundColor: '#E8E3D9', borderRadius: 9 },
  pieceName: { fontSize: 11, fontWeight: '600', color: colors.ink },
  outfitBottom: { padding: 16, flexDirection: 'row', gap: 9, alignItems: 'flex-start' },
  cardTitle: { fontSize: 21, color: colors.ink, fontFamily: 'serif', marginVertical: 4 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale, borderRadius: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  panel: { backgroundColor: colors.paper, borderRadius: 17, padding: 17, borderWidth: 1, borderColor: colors.line, gap: 12 },
});
