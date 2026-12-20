import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Chip, colors, OutfitCard, Section, ui } from './ui';
import { useWardrobe } from '../lib/wardrobe';
import { assessPurchase, formatMoney, readShoppingSummary, removeArchivedPurchase, type PurchaseRecord, type ShoppingAssessment, type ShoppingSummary } from '../lib/shopping';

export function ShoppingAssistant({ presetId, onSelect }: { presetId?: string; onSelect: (id: string) => void }) {
  const router = useRouter();
  const { items, wishlist, refresh } = useWardrobe();
  const selected = wishlist.find(item => item.id === presetId);
  const eligible = wishlist.filter(item => !['uploading', 'deleting'].includes(item.image_status) && item.category !== 'Uncategorized');
  const [summary, setSummary] = useState<ShoppingSummary>();
  const [assessment, setAssessment] = useState<ShoppingAssessment>();
  const [summaryError, setSummaryError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<PurchaseRecord>();
  const [removing, setRemoving] = useState(false);
  const result = assessment?.item_id === selected?.id ? assessment : undefined;

  const reloadSummary = useCallback(async () => {
    try { setSummary(await readShoppingSummary()); setSummaryError(''); }
    catch (failure) { setSummaryError(failure instanceof Error ? failure.message : 'Unable to load shopping totals.'); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void reloadSummary(); }, [reloadSummary]));

  async function assess() {
    if (!selected || busy) return;
    setBusy(true); setError('');
    try {
      const [result] = await Promise.all([assessPurchase(selected.id), refresh()]);
      setAssessment(result);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to assess this purchase.'); }
    finally { setBusy(false); }
  }

  async function removeRecord() {
    if (!archiveTarget) return;
    setRemoving(true); setSummaryError('');
    try { await removeArchivedPurchase(archiveTarget.source_item_id); setArchiveTarget(undefined); await reloadSummary(); }
    catch (failure) { setSummaryError(failure instanceof Error ? failure.message : 'Unable to remove the archived purchase.'); }
    finally { setRemoving(false); }
  }

  return <View style={{ gap: 18 }}>
    <View style={ui.panel}><Text style={ui.sectionTitle}>Evaluate a purchase</Text>
      <Text style={ui.body}>Check which pieces you already own can work with a wishlist item, and look for potential duplicates before buying.</Text>
      <View style={ui.row}>{eligible.map(item => <Chip key={item.id} label={item.name} selected={selected?.id === item.id} onPress={() => { if (!busy) { onSelect(item.id); setError(''); } }} />)}</View>
      {!eligible.length && <Text style={ui.body}>Add and categorize a wishlist item to assess it.</Text>}
      <Button label={busy ? 'Checking your wardrobe...' : result ? 'Reassess purchase' : 'Assess purchase'} icon="sparkles-outline" disabled={!selected || !eligible.some(item => item.id === selected.id) || busy} onPress={assess} />
    </View>
    {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    {result && <>
      <View style={ui.panel}>
        <Text style={ui.sectionTitle}>{result.item_name}</Text>
        <Text style={ui.small}>Color compatibility in evaluated outfits</Text>
        <Text style={s.score}>{result.stats.candidate_count ? `${result.stats.score}%` : 'No combinations'}</Text>
        <View style={s.track}><View style={[s.fill, { width: `${result.stats.score}%` }]} /></View>
        <Text style={ui.body}>{result.stats.coordinated_count} of {result.stats.candidate_count} evaluated combinations have coordinated colors. {result.stats.compatible_item_ids.length} distinct owned pieces appear in those looks.</Text>
        {result.stats.unknown_color_count > 0 && <Text style={ui.small}>{result.stats.unknown_color_count} combinations have incomplete color tags.</Text>}
        <View style={ui.row}>{result.stats.compatible_item_ids.map(id => items.find(item => item.id === id)).filter(item => item !== undefined).slice(0, 8).map(item => <View key={item.id} style={s.piece}>{item.imageUri && <Image source={{ uri: item.imageUri }} style={s.thumbnail} resizeMode="contain" accessibilityLabel={item.name} />}<Text style={ui.small}>{item.name}</Text></View>)}</View>
        {result.stats.compatible_item_ids.length > 8 && <Text style={ui.small}>And {result.stats.compatible_item_ids.length - 8} more owned pieces</Text>}
        {result.price !== null && <Text style={ui.name}>Recorded price {formatMoney(result.currency, result.price)}</Text>}
        {result.price_per_combination !== null && <Text style={ui.body}>{formatMoney(result.currency, result.price_per_combination)} per coordinated combination, based on the recorded price and the combinations evaluated.</Text>}
        <Text style={ui.small}>The matching engine evaluates a limited selection of combinations from your wardrobe.</Text>
      </View>
      <View style={ui.panel}><Text style={ui.sectionTitle}>Potential duplicates ({result.duplicate_count})</Text>
        {result.duplicates.length ? result.duplicates.map(match => { const item = items.find(value => value.id === match.id); return <View key={match.id} style={s.match}>
          {item?.imageUri && <Image source={{ uri: item.imageUri }} style={s.thumbnail} resizeMode="contain" accessibilityLabel={match.name} />}
          <View style={{ flex: 1, gap: 4 }}><Text style={ui.name}>{match.name}</Text><Text style={ui.small}>{match.reasons.join(' / ')}</Text><Button label="View owned item" secondary onPress={() => router.setParams({ view: 'owned', item: match.id })} /></View>
        </View>; }) : <Text style={ui.body}>No potential duplicates were identified by the available photo and garment details.</Text>}
        {result.duplicate_count > result.duplicates.length && <Text style={ui.small}>Showing the {result.duplicates.length} closest matches.</Text>}
        <Text style={ui.small}>Photo comparison covered {result.photo_checked} of {result.photo_candidates} owned items in the same category. Similarity is an estimate.</Text>
        <Text style={ui.body}>{result.advice}</Text>
        <Button label="Compare outfit options" secondary disabled={!result.outfits.length} onPress={() => router.push({ pathname: '/studio', params: { mode: 'Compare', prospectiveId: result.item_id } })} />
      </View>
      {result.outfits.length > 0 && <Section title="Example combinations" />}
      {result.outfits.slice(0, 2).map(outfit => <OutfitCard key={outfit.signature} outfit={outfit} onTryOn={(look, savedId) => router.push({ pathname: '/studio', params: { mode: 'Try on', items: look.items.map(item => item.id).join(','), outfitId: savedId } })} />)}
    </>}
    <Section title="Shopping summary" />
    {loading && <ActivityIndicator color={colors.olive} />}
    {summaryError ? <Text accessibilityLiveRegion="polite" style={s.error}>{summaryError}</Text> : null}
    {summary && <>
      <View style={ui.panel}><Text style={ui.sectionTitle}>Recorded spending</Text>
        {!summary.purchases.length && <Text style={ui.body}>Purchased wishlist items will appear here.</Text>}
        {summary.purchases.map(total => <View key={total.currency} style={s.total}>
          <Text style={s.amount}>{formatMoney(total.currency, total.total)}</Text><Text style={ui.small}>{total.item_count} recorded {total.item_count === 1 ? 'purchase' : 'purchases'} / {total.missing_price_count} without price</Text>
          <Text style={ui.body}>This month {formatMoney(total.currency, total.month_total ?? '0')}</Text>
          {Boolean(total.month_missing_price_count) && <Text style={ui.small}>{total.month_missing_price_count} this month without price</Text>}
        </View>)}
        <Text style={ui.small}>Totals use recorded purchase prices. Different currencies are shown separately.</Text>
      </View>
      <View style={ui.panel}><Text style={ui.sectionTitle}>Wishlist value</Text>
        {!summary.wishlist.length && <Text style={ui.body}>Your wishlist is empty.</Text>}
        {summary.wishlist.map(total => <View key={total.currency} style={s.total}><Text style={s.amount}>{formatMoney(total.currency, total.total)}</Text><Text style={ui.small}>{total.item_count} prospective {total.item_count === 1 ? 'purchase' : 'purchases'} / {total.missing_price_count} without price</Text></View>)}
      </View>
      <Section title="Recent purchases" />
      {!summary.recent.length && <View style={ui.panel}><Text style={ui.body}>No purchases recorded yet.</Text></View>}
      {summary.recent.map(record => <View key={record.source_item_id} style={ui.panel}>
        <Text style={ui.name}>{record.name}</Text><Text style={ui.body}>{record.price === null ? 'Price not recorded' : formatMoney(record.currency, record.price)}</Text><Text style={ui.small}>{new Date(record.purchased_at).toLocaleDateString()}{record.clothing_item_id ? '' : ' / Removed from wardrobe'}</Text>
        {record.clothing_item_id ? <Button label="View purchase" secondary onPress={() => router.setParams({ view: 'purchased', item: record.clothing_item_id! })} /> : <Button label="Remove purchase record" secondary onPress={() => setArchiveTarget(record)} />}
      </View>)}
    </>}
    <Button label="Refresh shopping summary" secondary onPress={() => { void reloadSummary(); }} />
    <Modal visible={Boolean(archiveTarget)} transparent animationType="fade" onRequestClose={() => { if (!removing) setArchiveTarget(undefined); }}><View style={s.overlay}><View style={ui.panel}>
      <Text style={ui.sectionTitle}>Remove archived purchase?</Text><Text style={ui.body}>Its recorded price will be removed from spending totals.</Text>
      {summaryError ? <Text style={s.error}>{summaryError}</Text> : null}
      <Button label="Confirm remove purchase" disabled={removing} onPress={removeRecord} /><Button label="Cancel" secondary disabled={removing} onPress={() => setArchiveTarget(undefined)} />
    </View></View></Modal>
  </View>;
}

const s = StyleSheet.create({
  score: { fontSize: 38, fontFamily: 'serif', color: colors.olive },
  amount: { fontSize: 28, fontFamily: 'serif', color: colors.olive },
  track: { height: 8, backgroundColor: colors.pale, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.olive },
  piece: { width: 65, gap: 4 },
  thumbnail: { width: 65, height: 65, borderRadius: 10, backgroundColor: colors.cream },
  match: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 },
  total: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 9, gap: 4 },
  error: { color: '#A33B30', fontSize: 14 },
  overlay: { flex: 1, backgroundColor: '#25282081', justifyContent: 'center', padding: 24 },
});
