import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, colors, Header, OutfitCard, Screen, Section, ui } from '../../components/ui';
import { useOutfits } from '../../lib/outfits';
import { useWardrobe } from '../../lib/wardrobe';
import { dateFromKey, localDateKey, usePlanner, type WearEvent } from '../../lib/planner';

const modes = ['Calendar', 'History', 'Usage'] as const;
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDate(key: string) {
  return dateFromKey(key).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function Planner() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; mode?: string }>();
  const { today, planned, history, usage, loading, error: libraryError, refresh, plan, move, removePlan, markWorn, removeWear } = usePlanner();
  const selected = params.date ?? today;
  const selectedDate = dateFromKey(selected);
  const mode = modes.find(value => value === params.mode) ?? 'Calendar';
  const { saved: allSaved, refresh: refreshOutfits } = useOutfits();
  const { items, refresh: refreshWardrobe } = useWardrobe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [moveSource, setMoveSource] = useState<{ date: string; outfitId: string }>();
  const [wearToRemove, setWearToRemove] = useState<WearEvent>();
  const [historyLimit, setHistoryLimit] = useState(20);

  useFocusEffect(useCallback(() => {
    void Promise.all([refresh(), refreshOutfits(), refreshWardrobe()]).catch(() => {});
  }, [refresh, refreshOutfits, refreshWardrobe]));

  const saved = allSaved.filter(outfit => outfit.items.every(piece => items.some(item => item.id === piece.id && !['uploading', 'deleting'].includes(item.image_status))));
  const current = allSaved.find(outfit => outfit.id === planned[selected]);
  const currentAvailable = saved.some(outfit => outfit.id === current?.id);
  const worn = history.find(event => event.worn_date === selected);
  const wornDays = new Set(history.map(event => event.worn_date));
  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((firstDay.getDay() + daysInMonth) / 7);
  const rankedItems = [...items].sort((a, b) => (usage[b.id]?.count ?? 0) - (usage[a.id]?.count ?? 0) || a.name.localeCompare(b.name));
  const usedItems = rankedItems.filter(item => usage[item.id]);

  function selectDate(date: string) {
    if (!busy) { router.setParams({ date }); setError(''); }
  }

  function changeMonth(offset: number) {
    selectDate(localDateKey(new Date(year, month + offset, 1)));
  }

  function openDay(date: string) {
    setMoveSource(undefined);
    router.setParams({ date, mode: 'Calendar' });
  }

  async function act(action: () => Promise<void>, after?: () => void) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); after?.(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update your planner.'); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Header eyebrow="DRESS WITH INTENTION" title="Outfit planner" description="Schedule looks, record what you wear, and discover your most-used pieces." />
    <View style={ui.row}>{modes.map(value => <Chip key={value} label={value} selected={value === mode} onPress={() => { if (!busy) { setMoveSource(undefined); setError(''); router.setParams({ mode: value }); } }} />)}</View>
    {loading && <ActivityIndicator color={colors.olive} />}
    {libraryError ? <View style={ui.panel}><Text style={ui.body}>{libraryError}</Text><Button label="Refresh planner" secondary onPress={() => act(refresh)} disabled={busy} /></View> : null}
    {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    {mode === 'Calendar' && <>
      <View style={ui.panel}>
        <View style={ui.section}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => changeMonth(-1)} disabled={busy} style={ui.iconButton}><Ionicons name="chevron-back" size={21} color={colors.olive} /></Pressable>
          <Text style={ui.sectionTitle}>{firstDay.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => changeMonth(1)} disabled={busy} style={ui.iconButton}><Ionicons name="chevron-forward" size={21} color={colors.olive} /></Pressable>
        </View>
        <View style={s.week}>{weekdays.map(day => <Text key={day} style={[ui.small, s.weekday]}>{day}</Text>)}</View>
        {Array.from({ length: weeks }, (_, week) => <View key={week} style={s.week}>{Array.from({ length: 7 }, (_, weekday) => {
          const day = week * 7 + weekday - firstDay.getDay() + 1;
          if (day < 1 || day > daysInMonth) return <View key={weekday} style={s.day} />;
          const key = localDateKey(new Date(year, month, day));
          const active = selected === key;
          return <Pressable key={weekday} accessibilityRole="button" accessibilityLabel={formatDate(key) + (planned[key] ? ', planned' : '') + (wornDays.has(key) ? ', worn' : '')} accessibilityState={{ selected: active }} disabled={busy} onPress={() => selectDate(key)} style={[s.day, key === today && s.today, active && s.activeDay]}>
            <Text style={[s.dayNumber, active && { color: '#fff' }]}>{day}</Text>
            <View style={s.markers}><View style={[s.dot, { backgroundColor: planned[key] ? active ? '#fff' : colors.olive : 'transparent' }]} /><View style={[s.dot, { backgroundColor: wornDays.has(key) ? '#C19967' : 'transparent' }]} /></View>
          </Pressable>;
        })}</View>)}
        <View style={ui.section}><View style={ui.row}><View style={[s.dot, { backgroundColor: colors.olive }]} /><Text style={ui.small}>Planned</Text><View style={[s.dot, { backgroundColor: '#C19967' }]} /><Text style={ui.small}>Worn</Text></View><Pressable accessibilityRole="button" onPress={() => selectDate(today)}><Text style={ui.action}>Today</Text></Pressable></View>
      </View>
      <Section title={formatDate(selected)} />
      {moveSource ? <View style={ui.panel}>
        <Text style={ui.sectionTitle}>Reschedule outfit</Text><Text style={ui.body}>From {formatDate(moveSource.date)} to {formatDate(selected)}.</Text>
        {planned[selected] && selected !== moveSource.date && <Text style={s.error}>This day already has a planned look.</Text>}
        <Button label="Confirm reschedule" disabled={busy || selected === moveSource.date || Boolean(planned[selected])} onPress={() => act(() => move(moveSource.date, selected, moveSource.outfitId), () => setMoveSource(undefined))} />
        <Button label="Cancel reschedule" secondary disabled={busy} onPress={() => setMoveSource(undefined)} />
      </View> : <>
        {current ? <>
          <OutfitCard outfit={current} onTryOn={(look, savedId) => router.push({ pathname: '/studio', params: { mode: 'Try on', items: look.items.map(item => item.id).join(','), outfitId: savedId } })} />
          <View style={ui.panel}>
            {!currentAvailable && <Text style={s.error}>Some pieces are unavailable in your owned wardrobe. Replace or remove this plan.</Text>}
            {selected <= today && !worn && <Button label="Mark worn" icon="checkmark-circle-outline" disabled={busy || !currentAvailable} onPress={() => act(() => markWorn(selected, current.id))} />}
            <Button label="Reschedule" secondary disabled={busy || !currentAvailable} onPress={() => setMoveSource({ date: selected, outfitId: current.id })} />
            <Button label="Remove plan" secondary disabled={busy} onPress={() => act(() => removePlan(selected, current.id))} />
          </View>
        </> : <View style={ui.panel}><Text style={ui.sectionTitle}>Nothing planned yet</Text><Text style={ui.body}>Choose a saved look for this day.</Text></View>}
        {worn && <WearCard event={worn} action={<Button label="Remove wear record" secondary disabled={busy} onPress={() => setWearToRemove(worn)} />} />}
        <Section title={current ? 'Change planned look' : 'Choose a saved look'} />
        {saved.length ? saved.map(outfit => <View key={outfit.id} style={ui.panel}>
          <Text style={ui.sectionTitle}>{outfit.name}</Text>
          <Text style={ui.small}>{outfit.items.map(piece => piece.name).join(' + ')}</Text>
          <Button label={current?.id === outfit.id ? 'Already planned' : current ? 'Replace plan' : 'Plan this outfit'} secondary disabled={busy || current?.id === outfit.id} onPress={() => act(() => plan(selected, outfit.id, Boolean(current)))} />
          {!worn && selected <= today && current?.id !== outfit.id && <Button label="Log as worn" secondary disabled={busy} onPress={() => act(() => markWorn(selected, outfit.id))} />}
        </View>) : <View style={ui.panel}><Text style={ui.body}>Save a complete look with available owned clothing to plan it.</Text><Button label="Explore saved outfits" secondary onPress={() => router.push({ pathname: '/studio', params: { mode: 'Saved' } })} /></View>}
      </>}
    </>}
    {mode === 'History' && <>
      <Section title="Outfit history" />
      <Text style={ui.body}>{history.length} {history.length === 1 ? 'day' : 'days'} with a recorded outfit.</Text>
      {!history.length && <View style={ui.panel}><Text style={ui.body}>Mark an outfit worn in the calendar to start your history.</Text><Button label="Open calendar" secondary onPress={() => openDay(today)} /></View>}
      {history.slice(0, historyLimit).map(event => <WearCard key={event.worn_date} event={event} action={<Button label="View day" secondary onPress={() => openDay(event.worn_date)} />} />)}
      {history.length > historyLimit && <Button label="Load more history" secondary onPress={() => setHistoryLimit(value => value + 20)} />}
    </>}
    {mode === 'Usage' && <>
      <View style={ui.panel}><Text style={ui.sectionTitle}>Wardrobe usage</Text><View style={ui.section}><View><Text style={s.stat}>{usedItems.length}</Text><Text style={ui.small}>Pieces worn</Text></View><View><Text style={s.stat}>{items.length - usedItems.length}</Text><Text style={ui.small}>Yet to wear</Text></View><View><Text style={s.stat}>{history.length}</Text><Text style={ui.small}>Days logged</Text></View></View><Text style={ui.body}>Counts are based on your recorded outfits and update when a wear record is removed.</Text></View>
      <Section title="Most worn clothing" />
      {!rankedItems.length && <View style={ui.panel}><Text style={ui.body}>Add wardrobe items to start tracking your clothing usage.</Text></View>}
      {rankedItems.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/wardrobe', params: { view: 'owned', item: item.id } })} style={[ui.panel, s.usageRow]}>
        {item.imageUri ? <Image source={{ uri: item.imageUri }} style={s.thumbnail} resizeMode="contain" accessibilityLabel={item.name} /> : <View style={s.thumbnail}><Ionicons name="shirt-outline" size={25} color={colors.olive} /></View>}
        <View style={{ flex: 1, gap: 4 }}><Text style={ui.name}>{item.name}</Text><Text style={ui.small}>{usage[item.id] ? 'Last worn ' + formatDate(usage[item.id].lastWorn) : 'No wear records yet'}</Text></View>
        <View style={{ alignItems: 'center' }}><Text style={s.stat}>{usage[item.id]?.count ?? 0}</Text><Text style={ui.small}>{usage[item.id]?.count === 1 ? 'wear' : 'wears'}</Text></View>
      </Pressable>)}
    </>}
    <Modal visible={Boolean(wearToRemove)} transparent animationType="fade" onRequestClose={() => { if (!busy) setWearToRemove(undefined); }}><View style={s.overlay}><View style={ui.panel}>
      <Text style={ui.sectionTitle}>Remove this wear record?</Text><Text style={ui.body}>This will remove the day from your history and subtract its clothing wear counts.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button label="Confirm remove wear" disabled={busy} onPress={() => { if (wearToRemove) void act(() => removeWear(wearToRemove.worn_date, wearToRemove.recorded_at), () => setWearToRemove(undefined)); }} />
      <Button label="Cancel" secondary disabled={busy} onPress={() => setWearToRemove(undefined)} />
    </View></View></Modal>
  </Screen>;
}

function WearCard({ event, action }: { event: WearEvent; action: ReactNode }) {
  const { items } = useWardrobe();
  const outfit = event.outfit_snapshot;
  return <View style={ui.panel}>
    <View style={ui.section}><Text style={ui.small}>{formatDate(event.worn_date)}</Text><View style={ui.row}><Ionicons name="checkmark-circle" size={18} color={colors.olive} /><Text style={ui.name}>Worn</Text></View></View>
    <Text style={ui.sectionTitle}>{outfit.name}</Text>
    <View style={ui.row}>{outfit.items.map(piece => {
      const item = items.find(value => value.id === piece.id);
      return <View key={piece.id} style={s.historyPiece}>{item?.imageUri ? <Image source={{ uri: item.imageUri }} style={s.thumbnail} resizeMode="contain" accessibilityLabel={piece.name} /> : <View style={[s.thumbnail, { backgroundColor: piece.swatch }]} />}<Text style={ui.small}>{piece.name}</Text></View>;
    })}</View>
    <Text style={ui.body}>{outfit.style} / {outfit.occasion}</Text>{action}
  </View>;
}

const s = StyleSheet.create({
  week: { flexDirection: 'row', gap: 3 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 4 },
  day: { flex: 1, borderRadius: 9, minHeight: 43, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', gap: 3 },
  today: { borderColor: colors.olive },
  activeDay: { backgroundColor: colors.olive },
  dayNumber: { fontSize: 15, fontWeight: '600', color: colors.ink },
  markers: { flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  stat: { fontSize: 25, color: colors.olive, fontFamily: 'serif' },
  usageRow: { flexDirection: 'row', alignItems: 'center' },
  thumbnail: { width: 65, height: 65, borderRadius: 10, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  historyPiece: { width: 76, gap: 4, alignItems: 'center' },
  error: { color: '#A33B30', fontSize: 14 },
  overlay: { flex: 1, backgroundColor: '#25282081', justifyContent: 'center', padding: 24 },
});
