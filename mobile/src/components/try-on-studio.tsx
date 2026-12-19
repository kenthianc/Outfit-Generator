import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { Button, Chip, colors, Section, ui } from './ui';
import { PersonalPhotos } from './personal-photos';
import { useTryOn, tryOnSlot, type TryOnResult } from '../lib/try-on';
import { useWardrobe, type ClothingItem } from '../lib/wardrobe';
import { useOutfits, type SavedOutfit } from '../lib/outfits';

export function TryOnStudio({ presetIds = [], presetOutfitId }: { presetIds?: string[]; presetOutfitId?: string }) {
  const { photos, results, config, loading, error: libraryError, refresh, generate, retry, saveResult, removeResult } = useTryOn();
  const { items, wishlist } = useWardrobe();
  const { saved } = useOutfits();
  const router = useRouter();
  const [photoId, setPhotoId] = useState<string>();
  const [selectedIds, setSelectedIds] = useState(presetIds);
  const [outfitId, setOutfitId] = useState(presetOutfitId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [target, setTarget] = useState<TryOnResult>();
  const [deleting, setDeleting] = useState(false);
  const pendingRequest = useRef<{ key: string; id: string } | null>(null);
  const photo = photos.find(item => item.id === photoId && item.status === 'ready') ?? photos.find(item => item.status === 'ready');
  const eligible = [...items, ...wishlist].filter(item => tryOnSlot(item));
  const selected = eligible.filter(item => selectedIds.includes(item.id));
  const excluded = selectedIds.length - selected.length;
  const visible = results.filter(result => !savedOnly || result.saved);
  const comparable = results.filter(result => result.status === 'ready' && result.personal_photo_id === photo?.id && result.imageUri);
  const compared = comparable.filter(result => compareIds.includes(result.id));

  function toggleComparison(id: string) {
    setCompareIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current.slice(-1), id]);
  }

  function choose(item: ClothingItem) {
    setOutfitId(undefined); setError('');
    if (selectedIds.includes(item.id)) { setSelectedIds(current => current.filter(id => id !== item.id)); return; }
    const slot = tryOnSlot(item);
    const conflicts: ReturnType<typeof tryOnSlot>[] = slot === 'one-piece' ? ['top', 'bottom', 'one-piece'] : slot === 'top' || slot === 'bottom' ? [slot, 'one-piece'] : [slot];
    setSelectedIds([...selected.filter(piece => !conflicts.includes(tryOnSlot(piece))).map(piece => piece.id), item.id]);
  }
  function selectOutfit(outfit: SavedOutfit) {
    setSelectedIds(outfit.items.map(item => item.id)); setOutfitId(outfit.id); setError('');
  }
  async function submit() {
    if (!photo || !selected.length || !config?.available || busy) return;
    setBusy(true); setError('');
    const ids = selected.map(item => item.id);
    const key = [photo.id, outfitId ?? '', ...[...ids].sort()].join('|');
    const id = pendingRequest.current?.key === key ? pendingRequest.current.id : randomUUID();
    pendingRequest.current = { key, id };
    try { await generate(id, photo.id, ids, outfitId); pendingRequest.current = null; }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not generate a preview.'); }
    finally { setBusy(false); }
  }
  async function erase() {
    if (!target) return;
    setDeleting(true); setError('');
    try { await removeResult(target); setTarget(undefined); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to delete the preview.'); }
    finally { setDeleting(false); }
  }

  return <View style={{ gap: 20 }}>
    <View style={ui.panel}><Text style={ui.sectionTitle}>Your virtual fitting room</Text><Text style={ui.body}>Visualize your selected garments on a personal photograph. The result is an AI-generated appearance preview; fit and sizing depend on the actual garment.</Text><Text style={ui.small}>{config?.available ? `${config.provider} · Local generation · No per-preview charge` : config?.message ?? 'Local try-on service is unavailable.'}</Text><Button label="Refresh fitting room" secondary icon="refresh-outline" onPress={refresh} /></View>
    <PersonalPhotos selectedId={photo?.id} onSelect={item => setPhotoId(item.id)} />
    <Section title="Choose clothing" />
    {saved.length > 0 && <View style={ui.panel}><Text style={ui.name}>From saved outfits</Text><View style={ui.row}>{saved.map(outfit => <Chip key={outfit.id} label={outfit.name} selected={outfit.id === outfitId} onPress={() => selectOutfit(outfit)} />)}</View></View>}
    <Text style={ui.body}>Choose one top and bottom, a one-piece, or an individual garment. One outer layer can be added. Local previews cover clothing; shoes, accessories and full suit sets are outside this model’s available categories.</Text>
    {excluded > 0 && <Text style={ui.small}>{excluded} {excluded === 1 ? 'piece is' : 'pieces are'} unavailable or outside the supported categories and will be omitted.</Text>}
    <View style={s.grid}>{eligible.map(item => {
      const active = selectedIds.includes(item.id);
      return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Select garment ${item.name}`} accessibilityState={{ selected: active }} onPress={() => choose(item)} style={[s.item, active && s.active]}>
        {item.imageUri ? <Image source={{ uri: item.imageUri }} style={s.thumbnail} resizeMode="contain" accessibilityLabel={item.name} /> : <View style={[s.thumbnail, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="shirt-outline" color={colors.muted} size={32} /></View>}
        <Text style={ui.name} numberOfLines={1}>{item.name}</Text><Text style={ui.small}>{item.ownership === 'prospective' ? 'Wishlist / ' : ''}{active ? 'Selected' : item.category}</Text>
      </Pressable>;
    })}</View>
    {!eligible.length && <View style={ui.panel}><Text style={ui.body}>Add a top, bottom, or one-piece to your wardrobe.</Text><Button label="Open wardrobe" secondary onPress={() => router.push('/wardrobe')} /></View>}
    <View style={ui.panel}><Text style={ui.sectionTitle}>Preview selection</Text><Text style={ui.body}>{photo ? photo.name : 'Choose a personal photo'} · {selected.length} {selected.length === 1 ? 'garment' : 'garments'}</Text>{selected.length > 1 && <Text style={ui.small}>Clothing is applied in sequence; later garments can change earlier details.</Text>}<Button label={busy ? 'Starting preview…' : 'Generate virtual try-on'} icon="sparkles-outline" disabled={!photo || !selected.length || !config?.available || busy} onPress={submit} /></View>
    {error || libraryError ? <Text accessibilityLiveRegion="polite" style={s.error}>{error || libraryError}</Text> : null}
    <Section title="Your previews" /><View style={ui.row}><Chip label="All previews" selected={!savedOnly} onPress={() => setSavedOnly(false)} /><Chip label="Saved previews" selected={savedOnly} onPress={() => setSavedOnly(true)} /></View>
    {loading && <ActivityIndicator color={colors.olive} />}
    {!visible.length && !loading && <View style={ui.panel}><Text style={ui.body}>{savedOnly ? 'Save a completed preview to keep it here.' : 'Generated previews will appear here.'}</Text></View>}
    {comparable.length >= 2 && <View style={ui.panel}><Text style={ui.sectionTitle}>Compare previews</Text><Text style={ui.body}>Select two completed previews of the same personal photo.</Text><View style={ui.row}>{comparable.map(result => <Chip key={result.id} label={result.item_snapshot.map(item => item.name).join(' + ')} selected={compareIds.includes(result.id)} onPress={() => toggleComparison(result.id)} />)}</View>{compared.length === 2 && <View style={{ flexDirection: 'row', gap: 8 }}>{compared.map(result => <View key={result.id} style={{ flex: 1, gap: 6 }}><Image source={{ uri: result.imageUri }} style={{ width: '100%', aspectRatio: 2 / 3, borderRadius: 10, backgroundColor: colors.cream }} resizeMode="contain" accessibilityLabel={result.item_snapshot.map(item => item.name).join(' + ')} /><Text style={ui.small}>{result.item_snapshot.map(item => item.name).join(' + ')}</Text></View>)}</View>}</View>}
    {visible.map(result => <ResultCard key={result.id} result={result} originalUri={photos.find(photo => photo.id === result.personal_photo_id)?.imageUri} onRetry={retry} onSave={saveResult} onRemove={() => setTarget(result)} modelAvailable={Boolean(config?.available)} />)}
    <Modal visible={Boolean(target)} transparent animationType="fade" onRequestClose={() => { if (!deleting) setTarget(undefined); }}><View style={s.overlay}><View style={ui.panel}><Text style={ui.sectionTitle}>Delete this preview?</Text><Text style={ui.body}>The generated photo will be removed from your account.</Text>{error ? <Text style={s.error}>{error}</Text> : null}<Button label="Confirm delete preview" disabled={deleting} onPress={erase} /><Button label="Cancel" secondary disabled={deleting} onPress={() => setTarget(undefined)} /></View></View></Modal>
  </View>;
}

function ResultCard({ result, originalUri, onRetry, onSave, onRemove, modelAvailable }: { result: TryOnResult; originalUri?: string; onRetry: (id: string) => Promise<void>; onSave: (result: TryOnResult) => Promise<void>; onRemove: () => void; modelAvailable: boolean }) {
  const [original, setOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(action: () => Promise<void>) { setBusy(true); setError(''); try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to update preview.'); } finally { setBusy(false); } }
  const image = original ? originalUri : result.imageUri;
  return <View style={ui.panel}>
    <Text style={ui.sectionTitle}>{result.item_snapshot.map(item => item.name).join(' + ')}</Text>
    {result.status === 'ready' ? <>{image ? <Image source={{ uri: image }} style={s.resultImage} resizeMode="contain" accessibilityLabel={original ? 'Original personal photo' : 'AI-generated try-on preview'} /> : <Text style={ui.body}>Preview image unavailable. Refresh the fitting room.</Text>}<View style={ui.row}><Chip label="AI preview" selected={!original} onPress={() => setOriginal(false)} /><Chip label="Original" selected={original} onPress={() => setOriginal(true)} /></View><Button label={result.saved ? 'Remove from saved' : 'Save preview'} icon={result.saved ? 'bookmark' : 'bookmark-outline'} secondary disabled={busy} onPress={() => act(() => onSave(result))} /></> : <><Text style={ui.body}>{result.status === 'queued' ? 'Waiting for the local model.' : result.status === 'processing' ? `Generating… ${result.completed_steps}/${result.item_ids.length} garments applied.` : result.status === 'deleting' ? 'Deletion incomplete.' : result.processing_error ?? 'Generation failed.'}</Text>{['queued', 'processing'].includes(result.status) && <ActivityIndicator color={colors.olive} />}{['queued', 'processing', 'failed'].includes(result.status) && <Button label={result.status === 'failed' ? 'Retry preview' : 'Retry stalled preview'} secondary disabled={busy || !modelAvailable} onPress={() => act(() => onRetry(result.id))} />}</>}
    {error ? <Text style={s.error}>{error}</Text> : null}<Pressable accessibilityRole="button" onPress={onRemove} disabled={busy}><Text style={s.error}>{result.status === 'deleting' ? 'Retry deletion' : 'Delete preview'}</Text></Pressable>
  </View>;
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  item: { width: '31.5%', padding: 7, gap: 5, backgroundColor: colors.paper, borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  active: { borderColor: colors.olive, backgroundColor: colors.pale },
  thumbnail: { width: '100%', aspectRatio: 0.85, borderRadius: 8, backgroundColor: colors.cream },
  resultImage: { width: '100%', aspectRatio: 0.74, borderRadius: 12, backgroundColor: colors.cream },
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#25282081' },
  error: { color: '#A33B30', fontSize: 14 },
});
