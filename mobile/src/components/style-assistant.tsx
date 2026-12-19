import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Chip, colors, OutfitCard, Section, ui } from './ui';
import { occasions, styles } from '../lib/demo';
import { useOutfits, type Outfit } from '../lib/outfits';
import { useWardrobe } from '../lib/wardrobe';
import { getStyleAdvice, type StylistAdvice } from '../lib/stylist';

export function StyleAssistant({ onTryOn }: { onTryOn: (outfit: Outfit, savedId?: string) => void }) {
  const router = useRouter();
  const { feedback, saved, react } = useOutfits();
  const { items, wishlist, refresh } = useWardrobe();
  const [style, setStyle] = useState('My preferences');
  const [occasion, setOccasion] = useState('Any occasion');
  const [focus, setFocus] = useState<'outfits' | 'colors'>('outfits');
  const [result, setResult] = useState<StylistAdvice>();
  const [busy, setBusy] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [error, setError] = useState('');
  const reactions = Object.values(feedback);
  const favoriteCount = saved.filter(value => value.favorite).length;

  function reset() { setResult(undefined); setError(''); }
  async function ask() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const [advice] = await Promise.all([getStyleAdvice(style === 'My preferences' ? null : style, occasion === 'Any occasion' ? null : occasion, focus), refresh()]);
      setResult(advice);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not get style advice.'); }
    finally { setBusy(false); }
  }

  async function clearReaction(signature: string) {
    setBusy(true); setError('');
    try { await react(signature.split(','), null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not clear this reaction.'); }
    finally { setBusy(false); }
  }

  return <View style={{ gap: 18 }}>
    <View style={ui.panel}>
      <Text style={ui.sectionTitle}>Your personal stylist</Text>
      <Text style={ui.body}>Get outfit ideas and color pairings from your own clothes. Rate looks to improve future suggestions.</Text>
      <View style={ui.row}>
        <Text style={ui.small}>{reactions.filter(value => value === 'like').length} liked</Text>
        <Text style={ui.small}>{reactions.filter(value => value === 'dislike').length} disliked</Text>
        <Text style={ui.small}>{favoriteCount} {favoriteCount === 1 ? 'favorite' : 'favorites'}</Text>
      </View>
      {reactions.length > 0 && <Button label={showFeedback ? 'Hide feedback' : 'Review feedback'} secondary disabled={busy} onPress={() => setShowFeedback(value => !value)} />}
      {showFeedback && Object.entries(feedback).map(([signature, reaction]) => <View key={signature} style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Text style={ui.name}>{signature.split(',').map(id => [...items, ...wishlist].find(item => item.id === id)?.name ?? 'Removed item').join(' + ')}</Text>
        <Text style={ui.small}>{reaction === 'like' ? 'Liked' : 'Disliked'}</Text>
        <Button label="Clear reaction" secondary disabled={busy} onPress={() => clearReaction(signature)} />
      </View>)}
      <Button label="Edit style preferences"  secondary onPress={() => router.push('/profile')} />
    </View>
    <View style={ui.panel}>
      <Text style={ui.name}>What would you like to explore?</Text>
      <View style={ui.row}><Chip label="Outfit ideas" selected={focus === 'outfits'} onPress={() => { if (!busy) { setFocus('outfits'); reset(); } }} /><Chip label="Color combinations" selected={focus === 'colors'} onPress={() => { if (!busy) { setFocus('colors'); reset(); } }} /></View>
      <Text style={ui.name}>Occasion</Text>
      <View style={ui.row}>{['Any occasion', ...occasions].map(value => <Chip key={value} label={value} selected={occasion === value} onPress={() => { if (!busy) { setOccasion(value); reset(); } }} />)}</View>
      <Text style={ui.name}>Style</Text>
      <View style={ui.row}>{['My preferences', ...styles].map(value => <Chip key={value} label={value} selected={style === value} onPress={() => { if (!busy) { setStyle(value); reset(); } }} />)}</View>
      <Button label={busy ? 'Reviewing your wardrobe...' : result ? 'Refresh advice' : 'Ask my stylist'} icon="sparkles-outline" onPress={ask} disabled={busy} />
      <Text style={ui.small}>{items.length} owned items available for styling</Text>
    </View>
    {error ? <Text accessibilityLiveRegion="polite" style={{ color: '#A33B30' }}>{error}</Text> : null}
    {result && <>
      <View style={ui.panel}>
        <Text style={ui.sectionTitle}>Styling advice</Text>
        {result.preferred_styles.length > 0 && <Text style={ui.small}>Your styles: {result.preferred_styles.join(', ')}</Text>}
        {result.preferred_colors.length > 0 && <Text style={ui.small}>Your colors: {result.preferred_colors.join(', ')}</Text>}
        {result.advice.map((paragraph, index) => <Text key={index} style={ui.body}>{paragraph}</Text>)}
        {!result.outfits.length && <Button label="Open wardrobe" secondary onPress={() => router.push({ pathname: '/wardrobe', params: { view: 'owned' } })} />}
      </View>
      {result.palettes.length > 0 && <>
        <Section title="Color combinations" />
        {result.palettes.map(palette => <View key={palette.outfit_signature} style={ui.panel}>
          <View style={{ flexDirection: 'row', gap: 6 }}>{palette.colors.map(color => <View key={color.name} style={{ flex: 1, gap: 4 }}><View style={{ height: 42, borderRadius: 8, backgroundColor: color.swatch, borderWidth: 1, borderColor: colors.line }} /><Text style={ui.small}>{color.name}</Text></View>)}</View>
          <Text style={ui.body}>{palette.description}</Text>
          <Text style={ui.small}>{result.outfits.find(look => look.signature === palette.outfit_signature)?.items.map(item => item.name).join(' + ')}</Text>
        </View>)}
      </>}
      {result.outfits.length > 0 && <Section title="Looks for you" />}
      {result.outfits.map(outfit => <OutfitCard key={outfit.signature} outfit={outfit} onTryOn={onTryOn} />)}
    </>}
  </View>;
}
