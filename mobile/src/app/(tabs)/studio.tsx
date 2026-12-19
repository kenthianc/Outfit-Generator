import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, colors, Header, OutfitCard, Screen, Section, ui } from '../../components/ui';
import { occasions, styles } from '../../lib/demo';
import { generateOutfits, useOutfits, type Outfit, type SavedOutfit } from '../../lib/outfits';
import { useWardrobe } from '../../lib/wardrobe';
import { StyleAssistant } from '../../components/style-assistant';
import { TryOnStudio } from '../../components/try-on-studio';

const modes = ['Generate', 'Stylist', 'Compare', 'Saved', 'Try on'] as const;

export default function Studio() {
  const params = useLocalSearchParams<{ mode?: string; items?: string; outfitId?: string; prospectiveId?: string }>();
  const router = useRouter();
  const mode = modes.find(value => value === params.mode) ?? 'Generate';
  const setMode = (value: typeof modes[number]) => router.setParams({ mode: value });
  const [style, setStyle] = useState('Any style');
  const [occasion, setOccasion] = useState('Any occasion');
  const [results, setResults] = useState<Outfit[]>([]);
  const [generated, setGenerated] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedOutfit | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { saved, loading, error: savedError, refresh, remove } = useOutfits();
  const { items, wishlist, refresh: refreshWardrobe } = useWardrobe();
  const comparisonItem = wishlist.find(item => item.id === params.prospectiveId);
  const [resultMode, setResultMode] = useState('');
  const generationKey = mode === 'Compare' ? 'Compare:' + (comparisonItem?.id ?? '') : 'Generate';
  const visible = mode === 'Saved' ? saved.filter(outfit => !favoritesOnly || outfit.favorite) : resultMode === generationKey ? results : [];

  useFocusEffect(useCallback(() => { void refresh().catch(() => {}); }, [refresh]));

  function resetResults() { setResults([]); setGenerated(false); setHasMore(false); setMessage(''); setError(''); }
  async function generate(more = false) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const [response] = await Promise.all([generateOutfits(style === 'Any style' ? null : style, occasion === 'Any occasion' ? null : occasion, more ? results.map(outfit => outfit.signature) : [], mode === 'Compare' ? comparisonItem?.id : undefined), refreshWardrobe()]);
      setResultMode(generationKey);
      setResults(current => more ? [...current, ...response.results] : response.results);
      setGenerated(true); setHasMore(response.has_more); setMessage(response.message ?? '');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to generate outfits.'); }
    finally { setBusy(false); }
  }

  async function deleteSaved() {
    if (!deleteTarget) return;
    setDeleting(true); setError('');
    try { await remove(deleteTarget); setDeleteTarget(null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to delete this outfit.'); }
    finally { setDeleting(false); }
  }

  return <Screen>
    <Header eyebrow="PERSONAL STYLING" title="Outfit studio" description="Discover combinations that feel like you." />
    <View style={ui.row}>{modes.map(label => <Chip key={label} label={label} selected={mode === label} onPress={() => setMode(label)} />)}</View>
    {mode === 'Compare' && <View style={ui.panel}><Text style={ui.sectionTitle}>Try before you buy</Text><Text style={ui.body}>Select a wishlist item to find complete looks that include that piece and your owned clothing.</Text><View style={ui.row}>{wishlist.map(item => <Chip key={item.id} label={item.name} selected={comparisonItem?.id === item.id} onPress={() => { if (!busy) { resetResults(); router.setParams({ prospectiveId: item.id }); } }} />)}</View><Button label="Open wishlist" secondary onPress={() => router.push({ pathname: '/wardrobe', params: { view: 'wishlist' } })} /></View>}
    {(mode === 'Generate' || mode === 'Compare') && <View style={ui.panel}>
      <Text style={ui.sectionTitle}>What are you dressing for?</Text><Text style={ui.small}>Occasion</Text>
      <View style={ui.row}>{['Any occasion', ...occasions].map(label => <Chip key={label} label={label} selected={occasion === label} onPress={() => { if (!busy) { setOccasion(label); resetResults(); } }} />)}</View>
      <Text style={ui.small}>Style</Text><View style={ui.row}>{['Any style', ...styles].map(label => <Chip key={label} label={label} selected={style === label} onPress={() => { if (!busy) { setStyle(label); resetResults(); } }} />)}</View>
      <Button label={busy ? 'Matching your clothes…' : mode === 'Compare' ? 'Compare outfits' : 'Generate outfits'} icon="sparkles-outline" onPress={() => generate()} disabled={busy || (mode === "Compare" && !comparisonItem)} />
      <Text style={ui.small}>{items.length} wardrobe {items.length === 1 ? 'item' : 'items'} · Color, style and occasion matching</Text>
    </View>}
    {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    {mode === 'Saved' && <><View style={ui.row}><Chip label="All saved" selected={!favoritesOnly} onPress={() => setFavoritesOnly(false)} /><Chip label="Favorites" selected={favoritesOnly} onPress={() => setFavoritesOnly(true)} /></View>{loading && <ActivityIndicator color={colors.olive} />}{savedError ? <View style={ui.panel}><Text style={ui.body}>{savedError}</Text><Button label="Reload saved looks" secondary onPress={() => { void refresh().catch(() => {}); }} /></View> : null}</>}
    {mode === 'Stylist' ? <StyleAssistant onTryOn={(look, savedId) => router.setParams({ mode: 'Try on', items: look.items.map(item => item.id).join(','), outfitId: savedId })} /> : mode === 'Try on' ? <TryOnStudio key={`${params.items ?? ''}|${params.outfitId ?? ''}`} presetIds={params.items?.split(',').filter(Boolean) ?? []} presetOutfitId={params.outfitId} /> : <>
      <Section title={mode === 'Saved' ? 'Saved looks' : mode === 'Compare' ? 'Purchase combinations' : 'Recommended outfits'} />
      {visible.map(outfit => <OutfitCard key={outfit.signature} outfit={outfit} onDelete={mode === 'Saved' ? setDeleteTarget : undefined} onTryOn={(look, savedId) => router.setParams({ mode: 'Try on', items: look.items.map(item => item.id).join(','), outfitId: savedId })} />)}
      {!visible.length && !busy && <View style={ui.panel}><Text style={ui.sectionTitle}>{mode === 'Saved' ? 'Your saved outfits' : generated && resultMode === generationKey ? 'No matching looks' : 'Ready to style your wardrobe?'}</Text><Text style={ui.body}>{mode === 'Saved' ? 'Save a generated look or tap its heart to add it to favorites.' : (resultMode === generationKey && message) || (mode === 'Compare' ? 'Select a prospective purchase and compare looks with your wardrobe.' : 'Choose your style and occasion, then generate combinations from your own clothes.')}</Text><Button label={mode === 'Saved' ? 'Explore looks' : 'Open wardrobe'} secondary onPress={() => mode === 'Saved' ? setMode('Generate') : router.push('/wardrobe')} /></View>}
      {(mode === 'Generate' || mode === 'Compare') && visible.length > 0 && <>{hasMore && results.length < 96 ? <Button label={busy ? 'Finding alternatives…' : 'More combinations'} secondary disabled={busy} onPress={() => generate(true)} /> : <Text style={ui.small}>{message || 'You’ve reached the end of this set. Change your filters to explore more.'}</Text>}</>}
    </>}
    <Modal transparent visible={Boolean(deleteTarget)} animationType="fade" onRequestClose={() => { if (!deleting) setDeleteTarget(null); }}><View style={s.overlay}><View style={ui.panel}><Text style={ui.sectionTitle}>Delete saved outfit?</Text><Text style={ui.body}>{deleteTarget?.name} will be removed from your saved looks and calendar plans.</Text>{error ? <Text style={s.error}>{error}</Text> : null}<Button label="Delete outfit" disabled={deleting} onPress={deleteSaved} /><Button label="Cancel" secondary disabled={deleting} onPress={() => setDeleteTarget(null)} /></View></View></Modal>
  </Screen>;
}

const s = StyleSheet.create({
  error: { color: '#A33B30', fontSize: 14 },
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#25282081' },
});
