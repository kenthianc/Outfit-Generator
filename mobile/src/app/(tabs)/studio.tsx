import { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, colors, Header, OutfitCard, Screen, Section, ui } from '../../components/ui';
import { occasions, outfits, styles } from '../../lib/demo';
import { usePreview } from '../../lib/preview-store';

const modes = ['Generate', 'Saved', 'Try on'] as const;

export default function Studio() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const mode = modes.find(value => value === params.mode) ?? 'Generate';
  const setMode = (value: typeof modes[number]) => router.setParams({ mode: value });
  const [style, setStyle] = useState('Any style');
  const [occasion, setOccasion] = useState('Any occasion');
  const [results, setResults] = useState(outfits);
  const { favorites } = usePreview();
  const visible = mode === 'Saved' ? outfits.filter(outfit => favorites.includes(outfit.id)) : results;

  return <Screen>
    <Header eyebrow="PERSONAL STYLING" title="Outfit studio" description="Discover combinations that feel like you." />
    <View style={ui.row}>{modes.map(label => <Chip key={label} label={label} selected={mode === label} onPress={() => setMode(label)} />)}</View>
    {mode === 'Generate' && <View style={ui.panel}>
      <Text style={ui.sectionTitle}>What are you dressing for?</Text><Text style={ui.small}>Occasion</Text>
      <View style={ui.row}>{['Any occasion', ...occasions].map(label => <Chip key={label} label={label} selected={occasion === label} onPress={() => setOccasion(label)} />)}</View>
      <Text style={ui.small}>Style</Text><View style={ui.row}>{['Any style', ...styles].map(label => <Chip key={label} label={label} selected={style === label} onPress={() => setStyle(label)} />)}</View>
      <Button label="Explore combinations" icon="sparkles-outline" onPress={() => setResults(outfits.filter(outfit => (style === 'Any style' || style === outfit.style) && (occasion === 'Any occasion' || occasion === outfit.occasion)))} />
      <Text style={ui.small}>Explore sample looks. AI outfit generation is planned for Phase 4.</Text>
    </View>}
    {mode === 'Try on' ? <View style={ui.panel}><Ionicons name="body-outline" size={42} color={colors.olive} /><Text style={ui.sectionTitle}>Your virtual fitting room</Text><Text style={ui.body}>Preview outfits on a personal full-body photo, using your wardrobe or wishlist.</Text><Text style={ui.small}>Planned for Phase 5</Text></View> : <><Section title={mode === 'Saved' ? 'Saved looks' : 'Sample combinations'} />{visible.map(outfit => <OutfitCard key={outfit.id} outfit={outfit} />)}{!visible.length && <View style={ui.panel}><Text style={ui.body}>{mode === 'Saved' ? 'Tap the heart on a look to save it here.' : 'No sample outfits match these filters. Try a different combination.'}</Text><Button label={mode === 'Saved' ? 'Explore looks' : 'Reset filters'} secondary onPress={() => { setMode('Generate'); setStyle('Any style'); setOccasion('Any occasion'); setResults(outfits); }} /></View>}</>}
  </Screen>;
}
