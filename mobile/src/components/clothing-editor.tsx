import { useState } from 'react';
import { Image, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Chip, colors, ui } from './ui';
import { FormField } from './form-field';
import { clothingCategories, emptyFields, type ClothingFields, type ClothingItem, useWardrobe } from '../lib/wardrobe';
import { occasions, styles } from '../lib/demo';

export function ClothingEditor({ id, item, onClose, prospective = false }: { id: string; item?: ClothingItem; onClose: () => void; prospective?: boolean }) {
  const { save, retry, remove, purchase } = useWardrobe();
  const [fields, setFields] = useState<ClothingFields>(() => item ? { name: item.name, category: item.category, color: item.color, swatch: item.swatch, brand: item.brand, size: item.size, material: item.material, styles: item.styles, occasions: item.occasions } : { ...emptyFields });
  const shopping = item?.ownership === 'prospective' || (!item && prospective);
  const shoppingDetails = shopping || Boolean(item?.purchased_at);
  const [url, setUrl] = useState(item?.product_url ?? '');
  const [price, setPrice] = useState(item?.price?.toString() ?? '');
  const [currency, setCurrency] = useState(item?.currency ?? 'PHP');
  const [notes, setNotes] = useState(item?.shopping_notes ?? '');
  const [confirmPurchase, setConfirmPurchase] = useState(false);
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [original, setOriginal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const needsPhoto = !item || item.image_status === 'uploading';
  const isProcessing = item?.image_status === 'processing';
  const canRetry = item && (['pending', 'failed', 'processing'].includes(item.image_status) || (item.image_status === 'ready' && Boolean(item.processing_error)));
  const image = asset?.uri ?? (original ? item?.originalUri : item?.processedUri ?? item?.imageUri);

  function field<K extends keyof ClothingFields>(key: K, value: ClothingFields[K]) { setFields(current => ({ ...current, [key]: value })); }
  function toggle(key: 'styles' | 'occasions', value: string) { field(key, fields[key].includes(value) ? fields[key].filter(entry => entry !== value) : [...fields[key], value]); }

  async function pick(camera: boolean) {
    setError('');
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Allow camera access to take a clothing photo.');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets[0]) setAsset(result.assets[0]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not select the photo.'); }
  }

  async function submit() {
    if (!fields.name.trim()) { setError('Enter a name for your clothing item.'); return; }
    if (needsPhoto && !asset) { setError('Choose or take a clothing photo first.'); return; }
    if (!/^#[0-9a-f]{6}$/i.test(fields.swatch)) { setError('Enter a valid hex color, such as #858585.'); return; }
    if (shoppingDetails && url.trim() && !/^https?:\/\/[^\s]+$/i.test(url.trim())) { setError('Enter an HTTP or HTTPS product link.'); return; }
    if (shoppingDetails && (!/^[A-Z]{3}$/.test(currency.trim().toUpperCase()) || (price.trim() && !/^\d{1,10}(\.\d{1,2})?$/.test(price.trim())))) { setError('Enter a three-letter currency and a valid nonnegative price.'); return; }
    setBusy(true); setError('');
    try { await save(id, { ...fields, name: fields.name.trim(), color: fields.color.trim(), brand: fields.brand.trim(), size: fields.size.trim(), material: fields.material.trim() }, asset, shoppingDetails ? { product_url: url.trim(), price: price.trim() ? Number(price) : null, currency: currency.trim().toUpperCase(), shopping_notes: notes.trim() } : undefined); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save this item. Try again.'); }
    finally { setBusy(false); }
  }

  async function runRetry() {
    setBusy(true); setError('');
    try { await retry(id); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to process the photo.'); }
    finally { setBusy(false); }
  }

  async function deleteItem() {
    if (!item) return;
    setBusy(true); setError('');
    try { await remove(item); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to delete this item. Retry deletion.'); }
    finally { setBusy(false); }
  }

  async function markPurchased() {
    setBusy(true); setError('');
    try { await purchase(id); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to mark purchased.'); }
    finally { setBusy(false); }
  }

  return <Modal transparent visible animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}><View style={s.overlay}><View style={s.modal}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Text style={ui.title}>{shopping ? (item ? 'Edit wishlist item' : 'Add prospective purchase') : (item ? 'Edit clothing' : 'Add clothing')}</Text>
    {image ? <Image source={{ uri: image }} style={s.image} resizeMode="contain" accessibilityLabel="Clothing photo preview" /> : <View style={s.emptyPhoto}><Text style={ui.body}>Select a clear photo of one clothing item.</Text></View>}
    {item?.processedUri && <View style={ui.row}><Chip label="Background removed" selected={!original} onPress={() => setOriginal(false)} /><Chip label="Original" selected={original} onPress={() => setOriginal(true)} /></View>}
    {needsPhoto && <View style={ui.row}><View style={{ flex: 1 }}><Button label="Gallery" icon="images-outline" secondary onPress={() => pick(false)} disabled={busy} /></View><View style={{ flex: 1 }}><Button label="Camera" icon="camera-outline" secondary onPress={() => pick(true)} disabled={busy} /></View></View>}
    <Text style={ui.body}>{needsPhoto ? 'Background removal, category and dominant color suggestions are generated after upload.' : `${item.image_status === 'ready' ? 'Photo processed' : `Image status: ${item.image_status}`}${item.processing_error ? ` · ${item.processing_error}` : ''}`}</Text>
    {item?.image_status !== 'deleting' && <>
      <FormField label="Name" placeholder="e.g. Everyday linen shirt" value={fields.name} onChangeText={value => field('name', value)} maxLength={120} editable={!busy && !isProcessing} />
      <Text style={ui.name}>Category</Text><View style={ui.row}>{clothingCategories.map(category => <Chip key={category} label={category} selected={fields.category === category} onPress={() => { if (!busy && !isProcessing) field('category', category); }} />)}</View>
      <FormField label="Color" placeholder="Automatic if left blank" value={fields.color} onChangeText={value => field('color', value)} editable={!busy && !isProcessing} />
      <FormField label="Color swatch (hex)" value={fields.swatch} onChangeText={value => field('swatch', value)} editable={!busy && !isProcessing} />
      <FormField label="Brand" placeholder="Optional" value={fields.brand} onChangeText={value => field('brand', value)} editable={!busy && !isProcessing} />
      <FormField label="Size" placeholder="Optional" value={fields.size} onChangeText={value => field('size', value)} editable={!busy && !isProcessing} />
      <FormField label="Material" placeholder="Optional" value={fields.material} onChangeText={value => field('material', value)} editable={!busy && !isProcessing} />
      {shoppingDetails && <>
        <Text style={ui.body}>{shopping ? "Save a product photo or screenshot from a shopping website, then attach its link and price." : "Correct the recorded purchase details to update your spending summary."}</Text>
        <FormField label="Product link" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" maxLength={2000} editable={!busy && !isProcessing} />
        <FormField label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" editable={!busy && !isProcessing} />
        <FormField label="Currency" value={currency} onChangeText={setCurrency} autoCapitalize="characters" maxLength={3} editable={!busy && !isProcessing} />
        <FormField label="Shopping notes" value={notes} onChangeText={setNotes} maxLength={1000} multiline editable={!busy && !isProcessing} />
      </>}
      {item?.purchased_at && <Text style={ui.small}>Purchased {new Date(item.purchased_at).toLocaleDateString()}</Text>}
      {item?.product_url && <Button label="Open product website" secondary disabled={busy} onPress={() => { void Linking.openURL(item.product_url).catch(() => setError('Unable to open product link.')); }} />}
      <Text style={ui.name}>Styles</Text><View style={ui.row}>{styles.map(style => <Chip key={style} label={style} selected={fields.styles.includes(style)} onPress={() => { if (!busy && !isProcessing) toggle('styles', style); }} />)}</View>
      <Text style={ui.name}>Occasions</Text><View style={ui.row}>{occasions.map(occasion => <Chip key={occasion} label={occasion} selected={fields.occasions.includes(occasion)} onPress={() => { if (!busy && !isProcessing) toggle('occasions', occasion); }} />)}</View>
    </>}
    {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    {item?.image_status !== 'deleting' && <Button label={busy ? 'Saving / processing…' : needsPhoto ? 'Save and process' : 'Save changes'} disabled={busy || isProcessing} onPress={submit} />}
    {shopping && item && ['ready', 'pending', 'failed'].includes(item.image_status) && (confirmPurchase ? <>
      <Text style={ui.body}>Move this item into your owned wardrobe using its saved details and photos?</Text>
      <Button label="Confirm purchase" disabled={busy} onPress={markPurchased} />
      <Button label="Cancel purchase" secondary disabled={busy} onPress={() => setConfirmPurchase(false)} />
    </> : <Button label="Mark purchased" secondary disabled={busy} onPress={() => setConfirmPurchase(true)} />)}
    {canRetry && <Button label={isProcessing ? 'Retry stalled processing' : 'Retry image processing'} secondary disabled={busy} onPress={runRetry} />}
    {item && (confirmDelete ? <><Text style={s.error}>Permanently remove this clothing item and its photos? {item.purchased_at ? "Its purchase record will remain in the shopping summary and can be removed there." : ""}</Text><Button label="Confirm delete" disabled={busy} onPress={deleteItem} /><Button label="Cancel deletion" secondary disabled={busy} onPress={() => setConfirmDelete(false)} /></> : <Button label={item.image_status === 'deleting' ? 'Retry deletion' : 'Delete item'} secondary disabled={busy} onPress={() => setConfirmDelete(true)} />)}
    <Button label="Close" secondary disabled={busy} onPress={onClose} />
  </ScrollView></View></View></Modal>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#25282081', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modal: { maxHeight: '94%', width: '100%', maxWidth: 460, backgroundColor: colors.background, borderRadius: 20 },
  content: { padding: 20, gap: 14 },
  image: { width: '100%', height: 215, backgroundColor: colors.cream, borderRadius: 13 },
  emptyPhoto: { width: '100%', minHeight: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream, borderRadius: 13, padding: 16 },
  error: { color: '#A33B30', fontSize: 14 },
});
