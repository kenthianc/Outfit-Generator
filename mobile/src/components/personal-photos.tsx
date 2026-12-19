import { useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Button, colors, Section, ui } from './ui';
import { FormField } from './form-field';
import { newPhotoId, useTryOn, type PersonalPhoto } from '../lib/try-on';

export function PersonalPhotos({ selectedId, onSelect }: { selectedId?: string; onSelect?: (photo: PersonalPhoto) => void }) {
  const { photos, loading, upload, rename, removePhoto } = useTryOn();
  const [editing, setEditing] = useState<{ id: string; photo?: PersonalPhoto }>();
  const [name, setName] = useState('');
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const current = photos.find(photo => photo.id === editing?.id) ?? editing?.photo;
  const needsPhoto = !current || current.status === 'uploading';

  function open(photo?: PersonalPhoto) {
    setEditing({ id: photo?.id ?? newPhotoId(), photo }); setName(photo?.name ?? 'My full-body photo'); setAsset(undefined); setError(''); setConfirmDelete(false);
  }
  async function choose(camera: boolean) {
    setError('');
    try {
      if (camera && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Allow camera access to take a photo.');
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets[0]) setAsset(result.assets[0]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to select a photo.'); }
  }
  async function save() {
    if (!editing || busy) return;
    if (!name.trim()) { setError('Enter a photo name.'); return; }
    if (needsPhoto && !asset) { setError('Choose a personal photo.'); return; }
    setBusy(true); setError('');
    try {
      if (needsPhoto && asset) await upload(editing.id, name.trim(), asset);
      else await rename(editing.id, name.trim());
      setEditing(undefined);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save the photo.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!current || busy) return;
    setBusy(true); setError('');
    try { await removePhoto(current); setEditing(undefined); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to delete the photo.'); }
    finally { setBusy(false); }
  }

  return <View style={{ gap: 12 }}>
    <Section title="Personal photos" action="Add photo" onPress={() => open()} />
    <Text style={ui.body}>Use a clear, well-lit full-body photo of yourself or someone who has agreed to the preview.</Text>
    {photos.length === 0 && !loading && <View style={ui.panel}><Ionicons name="body-outline" size={36} color={colors.olive} /><Text style={ui.body}>Add your first personal photo to start trying on outfits.</Text><Button label="Add personal photo" icon="camera-outline" onPress={() => open()} /></View>}
    <View style={s.grid}>{photos.map(photo => {
      const active = selectedId === photo.id && photo.status === 'ready';
      return <View key={photo.id} style={[s.card, active && s.active]}><Pressable accessibilityRole="button" accessibilityLabel={`Select ${photo.name}`} accessibilityState={{ selected: active }} onPress={() => onSelect && photo.status === 'ready' ? onSelect(photo) : open(photo)}>
        {photo.imageUri ? <Image source={{ uri: photo.imageUri }} style={s.thumb} resizeMode="contain" accessibilityLabel={photo.name} /> : <View style={[s.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="person-outline" size={30} color={colors.muted} /></View>}
        <Text style={ui.name} numberOfLines={1}>{photo.name}</Text>{active && <Text style={ui.small}>Selected</Text>}{photo.status !== 'ready' && <Text style={ui.small}>{photo.status === 'uploading' ? 'Upload incomplete' : 'Deletion incomplete'}</Text>}
      </Pressable><Pressable accessibilityRole="button" onPress={() => open(photo)}><Text style={ui.action}>Manage</Text></Pressable></View>;
    })}</View>
    <Modal visible={Boolean(editing)} transparent animationType="fade" onRequestClose={() => { if (!busy) setEditing(undefined); }}><View style={s.overlay}><View style={s.modal}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={ui.title}>{current ? 'Manage photo' : 'Add personal photo'}</Text>
      {asset?.uri || current?.imageUri ? <Image source={{ uri: asset?.uri ?? current?.imageUri }} style={s.preview} resizeMode="contain" accessibilityLabel="Personal photo preview" /> : <View style={s.empty}><Ionicons name="body-outline" size={48} color={colors.muted} /><Text style={ui.body}>Choose a full-body photo.</Text></View>}
      {needsPhoto && <View style={ui.row}><View style={{ flex: 1 }}><Button label="Gallery" icon="images-outline" secondary disabled={busy} onPress={() => choose(false)} /></View><View style={{ flex: 1 }}><Button label="Camera" icon="camera-outline" secondary disabled={busy} onPress={() => choose(true)} /></View></View>}
      {current?.status !== 'deleting' && <FormField label="Photo name" value={name} onChangeText={setName} maxLength={80} editable={!busy} />}
      <Text style={ui.small}>Your photo and generated previews are stored privately in your account.</Text>
      {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      {current?.status !== 'deleting' && <Button label={busy ? 'Saving…' : needsPhoto ? 'Upload photo' : 'Save name'} disabled={busy} onPress={save} />}
      {current && (confirmDelete ? <><Text style={s.error}>Remove this photo and all previews generated from it?</Text><Button label="Confirm delete photo" disabled={busy} onPress={remove} /><Button label="Cancel deletion" secondary disabled={busy} onPress={() => setConfirmDelete(false)} /></> : <Button label={current.status === 'deleting' ? 'Retry deletion' : 'Delete photo'} disabled={busy} secondary onPress={() => setConfirmDelete(true)} />)}
      <Button label="Close" secondary disabled={busy} onPress={() => setEditing(undefined)} />
    </ScrollView></View></View></Modal>
  </View>;
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48%', padding: 8, gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
  active: { borderColor: colors.olive, backgroundColor: colors.pale },
  thumb: { width: '100%', aspectRatio: 0.88, borderRadius: 9, backgroundColor: colors.cream, marginBottom: 6 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: '#25282081' },
  modal: { width: '100%', maxWidth: 440, maxHeight: '94%', backgroundColor: colors.background, borderRadius: 20 },
  content: { padding: 20, gap: 14 },
  preview: { width: '100%', height: 250, backgroundColor: colors.cream, borderRadius: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.cream, borderRadius: 12, gap: 8 },
  error: { color: '#A33B30', fontSize: 14 },
});
