import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const api = process.env.EXPO_PUBLIC_API_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const mail = 'http://127.0.0.1:54324';
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const testId = randomUUID().slice(0, 8);
const accounts = [];
const includeTryOn = process.argv.includes('--try-on');

// This suite creates and cleans up local-only test accounts. Do not point it at production.
for (const address of [url, api]) assert(['127.0.0.1', 'localhost'].includes(new URL(address).hostname), 'Use the local development services.');
assert(key, 'Set the local publishable key.');

async function emailCode(email, subject) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const search = await fetch(`${mail}/api/v1/search?query=${encodeURIComponent('to:' + email)}`);
    assert.equal(search.status, 200);
    const { messages } = await search.json();
    const message = messages.find(item => item.Subject.includes(subject));
    if (message) {
      const response = await fetch(`${mail}/api/v1/message/${message.ID}`);
      assert.equal(response.status, 200);
      const body = await response.json();
      const code = (body.HTML ?? '').match(/<strong>\s*(\d{6})\s*<\/strong>/i)?.[1] ?? (body.Text ?? '').match(/\b\d{6}\b/)?.[0];
      assert(code, 'Verification code not found in test email.');
      return code;
    }
    await delay(1000);
  }
  throw new Error('Local test email did not arrive.');
}

async function register(suffix) {
  const email = `outfit-release-${testId}-${suffix}@example.test`;
  const password = `Outfit-${randomUUID()}`;
  const c = createClient(url, key, options);
  const { data, error } = await c.auth.signUp({ email, password, options: { data: { display_name: 'Local release test' } } });
  assert.ifError(error);
  const account = { c, email, password, user: data.user.id };
  accounts.push(account);
  assert(!data.session, 'Email confirmation should be enabled.');
  const token = await emailCode(email, 'Confirm your Outfit Generator account');
  assert.ifError((await c.auth.verifyOtp({ email, token, type: 'email' })).error);
  return account;
}

async function call(account, path, body = {}, expectedStatus = 200) {
  const { data, error } = await account.c.auth.getSession();
  assert.ifError(error);
  const response = await fetch(api + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, expectedStatus, `${path}: ${JSON.stringify(result)}`);
  return result;
}

async function readRows(account, table, columns = '*') {
  const { data, error } = await account.c.from(table).select(columns);
  assert.ifError(error);
  return data;
}

async function addGarment(account, { name, category, color, swatch, file, ownership = 'owned', price = null, process = false, failFirst = false }) {
  const { c, user } = account;
  const { data: item, error } = await c.from('clothing_items').insert({
    user_id: user, name, category, color, swatch, ownership, price, currency: 'PHP',
    styles: ['Casual'], occasions: ['Everyday', 'Weekend'],
  }).select().single();
  assert.ifError(error);
  const upload = async () => assert.ifError((await c.storage.from('wardrobe').upload(item.original_image_path, await readFile(new URL(`../assets/wardrobe/${file}`, import.meta.url)), { contentType: 'image/jpeg' })).error);
  if (!failFirst) await upload();
  assert.ifError((await c.from('clothing_items').update({ image_status: 'pending' }).eq('id', item.id)).error);
  if (failFirst) {
    await call(account, `/v1/wardrobe/${item.id}/process`, {}, 422);
    const failed = await c.from('clothing_items').select('image_status').eq('id', item.id).single();
    assert.ifError(failed.error); assert.equal(failed.data.image_status, 'failed');
    await upload();
  }
  if (process || failFirst) {
    const processed = await call(account, `/v1/wardrobe/${item.id}/process`);
    assert.equal(processed.image_status, 'ready');
    assert(processed.image_fingerprint?.sha256);
    const signed = await c.storage.from('wardrobe').createSignedUrl(processed.thumbnail_path, 60);
    assert.ifError(signed.error);
    assert.equal((await fetch(signed.data.signedUrl)).status, 200);
    return processed;
  }
  return item;
}

async function cleanup(account) {
  const { c, user, email, password } = account;
  let { data: { session } } = await c.auth.getSession();
  if (!session) {
    const login = await c.auth.signInWithPassword({ email, password });
    if (login.error) {
      console.warn('Test account could not be signed in for cleanup:', email);
      return;
    }
    session = login.data.session;
  }
  assert.equal(session.user.id, user);
  for (const row of await readRows(account, 'try_on_results', 'id,image_path')) {
    assert.ifError((await c.from('try_on_results').update({ status: 'deleting', processing_token: null }).eq('id', row.id)).error);
    assert.ifError((await c.storage.from('try-on-results').remove([row.image_path])).error);
    assert.ifError((await c.from('try_on_results').delete().eq('id', row.id)).error);
  }
  for (const row of await readRows(account, 'personal_photos', 'id,image_path')) {
    assert.ifError((await c.from('personal_photos').update({ status: 'deleting' }).eq('id', row.id)).error);
    assert.ifError((await c.storage.from('personal-photos').remove([row.image_path])).error);
    assert.ifError((await c.from('personal_photos').delete().eq('id', row.id)).error);
  }
  for (const row of await readRows(account, 'clothing_items', 'id,original_image_path,processed_image_path,thumbnail_path')) {
    assert.ifError((await c.from('clothing_items').update({ image_status: 'deleting', processing_token: null }).eq('id', row.id)).error);
    assert.ifError((await c.storage.from('wardrobe').remove([row.original_image_path, row.processed_image_path, row.thumbnail_path])).error);
    assert.ifError((await c.from('clothing_items').delete().eq('id', row.id)).error);
  }
  assert.ifError((await c.rpc('delete_my_account')).error);
  await c.auth.signOut({ scope: 'local' });
  console.log('Cleaned up test account', email);
}

function dateKey(offset = 0) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + offset)).toISOString().slice(0, 10);
}

async function run() {
  const health = await (await fetch(api + '/health')).json();
  assert.equal(health.version, '1.0.0');
  const a = await register('a');
  const b = await register('b');
  assert.ifError((await a.c.from('profiles').update({ display_name: 'Release styling test', preferred_styles: ['Casual'], preferred_colors: ['Olive'] }).eq('user_id', a.user)).error);
  assert.equal((await readRows(b, 'profiles')).length, 1);
  const otherProfile = await b.c.from('profiles').select('user_id').eq('user_id', a.user);
  assert.equal(otherProfile.data.length, 0);
  await delay(1100);
  assert.ifError((await a.c.auth.resetPasswordForEmail(a.email)).error);
  const code = await emailCode(a.email, 'Reset your Outfit Generator password');
  assert.ifError((await a.c.auth.verifyOtp({ email: a.email, token: code, type: 'recovery' })).error);
  const newPassword = `Outfit-${randomUUID()}`;
  assert.ifError((await a.c.auth.updateUser({ password: newPassword })).error);
  a.password = newPassword;
  assert.ifError((await a.c.auth.signOut({ scope: 'local' })).error);
  assert.ifError((await a.c.auth.signInWithPassword({ email: a.email, password: a.password })).error);
  console.log('PASS registration, confirmation, login, profile and password recovery');

  const tee = await addGarment(a, { name: 'Ivory tee', category: 'Tops', color: 'Ivory', swatch: '#e9e2ce', file: 'tee.jpg', process: true });
  const trousers = await addGarment(a, { name: 'Olive trousers', category: 'Bottoms', color: 'Olive', swatch: '#656b42', file: 'trousers.jpg', failFirst: true });
  const shoe = await addGarment(a, { name: 'White sneakers', category: 'Shoes', color: 'White', swatch: '#f6f6f6', file: 'sneakers.jpg' });
  const shirt = await addGarment(a, { name: 'Linen shirt', category: 'Tops', color: 'Sand', swatch: '#cbb58e', file: 'linen-shirt.jpg' });
  const prospect = await addGarment(a, { name: 'Wishlist ivory tee', category: 'Tops', color: 'Ivory', swatch: '#e9e2ce', file: 'tee.jpg', ownership: 'prospective', price: 799.50 });
  assert.equal((await readRows(b, 'clothing_items')).length, 0);
  assert((await b.c.storage.from('wardrobe').download(tee.original_image_path)).error);
  assert((await b.c.storage.from('wardrobe').createSignedUrl(tee.original_image_path, 60)).error);
  const crossEdit = await b.c.from('clothing_items').update({ name: 'Denied' }).eq('id', tee.id).select('id');
  assert.ifError(crossEdit.error); assert.equal(crossEdit.data.length, 0);
  console.log('PASS wardrobe upload, processing, failed-job recovery, private signed images and isolation');

  const generated = await call(a, '/v1/outfits/generate', { style: 'Casual', occasion: 'Weekend' });
  assert(generated.results.length >= 2);
  assert(generated.results.every(look => look.items.every(item => item.id !== prospect.id)));
  const look = generated.results[0]; const liked = generated.results.at(-1);
  const save = await a.c.rpc('save_outfit', { p_item_ids: look.items.map(item => item.id), p_name: look.name, p_style: look.style, p_occasion: look.occasion, p_rationale: look.rationale, p_favorite: true });
  assert.ifError(save.error);
  const savedAgain = await a.c.rpc('save_outfit', { p_item_ids: look.items.map(item => item.id), p_name: look.name, p_style: look.style, p_occasion: look.occasion, p_rationale: look.rationale, p_favorite: true });
  assert.equal(savedAgain.data, save.data);
  assert.ifError((await a.c.rpc('set_outfit_feedback', { p_item_ids: liked.items.map(item => item.id), p_reaction: 'like' })).error);
  assert.ifError((await a.c.rpc('set_outfit_feedback', { p_item_ids: look.items.map(item => item.id), p_reaction: 'dislike' })).error);
  const personalized = await call(a, '/v1/stylist', { style: 'Casual', occasion: 'Weekend', focus: 'colors' });
  assert.equal(personalized.outfits[0].signature, liked.signature);
  assert(personalized.palettes.length);
  assert.equal((await readRows(b, 'outfits')).length, 0);
  assert((await b.c.rpc('set_outfit_feedback', { p_item_ids: look.items.map(item => item.id), p_reaction: 'like' })).error);
  console.log('PASS outfit generation, saved favorites, personalized reranking and color palettes');

  const shopping = await call(a, '/v1/shopping/compare', { prospective_id: prospect.id });
  assert(shopping.stats.coordinated_count > 0);
  assert(shopping.duplicates.some(item => item.id === tee.id && item.score === 100));
  assert(shopping.outfits.every(outfit => outfit.items.some(item => item.id === prospect.id)));
  await call(b, '/v1/shopping/compare', { prospective_id: prospect.id }, 404);
  const wishlist = await a.c.rpc('shopping_summary');
  assert.ifError(wishlist.error); assert.equal(wishlist.data.wishlist[0].total, '799.50');
  console.log('PASS prospective combinations, duplicate checks, wishlist value and isolation');

  const planDate = dateKey(1), movedDate = dateKey(2), today = dateKey();
  assert.ifError((await a.c.rpc('schedule_outfit', { p_date: planDate, p_outfit_id: save.data })).error);
  assert.ifError((await a.c.rpc('reschedule_outfit', { p_from: planDate, p_to: movedDate, p_outfit_id: save.data })).error);
  assert.ifError((await a.c.rpc('schedule_outfit', { p_date: today, p_outfit_id: save.data })).error);
  assert.ifError((await a.c.rpc('record_outfit_wear', { p_date: today, p_outfit_id: save.data })).error);
  assert.ifError((await a.c.rpc('record_outfit_wear', { p_date: today, p_outfit_id: save.data })).error);
  assert((await a.c.rpc('record_outfit_wear', { p_date: movedDate, p_outfit_id: save.data })).error);
  const wears = await readRows(a, 'outfit_wear_events');
  assert.equal(wears.length, 1);
  assert.equal(wears[0].outfit_snapshot.items.length, look.items.length);
  assert.equal((await readRows(b, 'outfit_schedule')).length, 0);
  assert.equal((await readRows(b, 'outfit_wear_events')).length, 0);
  console.log('PASS scheduling, rescheduling, idempotent wear tracking and history isolation');

  if (includeTryOn) {
    const config = await (await fetch(api + '/v1/try-on/config')).json();
    assert(config.available, 'Local virtual try-on model unavailable.');
    const photo = await a.c.from('personal_photos').insert({ id: randomUUID(), user_id: a.user, name: 'Release sample photo' }).select().single();
    assert.ifError(photo.error);
    const fixture = await readFile(process.env.OUTFIT_TEST_PERSON_PHOTO ?? new URL('../../backend/local-data/tryon-test-person.jpg', import.meta.url));
    assert.ifError((await a.c.storage.from('personal-photos').upload(photo.data.image_path, fixture, { contentType: 'image/jpeg' })).error);
    assert.ifError((await a.c.from('personal_photos').update({ status: 'ready' }).eq('id', photo.data.id)).error);
    assert((await b.c.storage.from('personal-photos').download(photo.data.image_path)).error);
    const request = { id: randomUUID(), photo_id: photo.data.id, item_ids: [shirt.id, trousers.id] };
    await call(a, '/v1/try-on', request, 202);
    await call(a, '/v1/try-on', request, 202);
    await call(b, '/v1/try-on', { ...request, id: randomUUID() }, 422);
    console.log('Waiting for real two-garment GPU preview...');
    const start = Date.now();
    let ready;
    while (Date.now() - start < 20 * 60 * 1000) {
      const { data: job, error } = await a.c.from('try_on_results').select('*').eq('id', request.id).single();
      assert.ifError(error);
      assert.notEqual(job.status, 'failed', job.processing_error);
      if (job.status === 'ready') { ready = job; break; }
      await delay(8000);
    }
    assert(ready, 'Try-on did not complete in time.');
    assert.equal(ready.completed_steps, 2);
    assert.ifError((await a.c.from('try_on_results').update({ saved: true }).eq('id', ready.id)).error);
    const image = await a.c.storage.from('try-on-results').download(ready.image_path);
    assert.ifError(image.error); assert(image.data.size > 1000);
    assert((await b.c.storage.from('try-on-results').download(ready.image_path)).error);
    assert.equal((await readRows(a, 'try_on_results')).length, 1);
    console.log(`PASS real GPU preview, duplicate-request guard and private saved output (${Math.round((Date.now()-start)/1000)} seconds)`);
  } else {
    console.log('GPU generation skipped (pass --try-on to verify the complete model workflow).');
  }

  assert.ifError((await a.c.from('clothing_items').update({ ownership: 'owned', purchased_at: new Date().toISOString() }).eq('id', prospect.id)).error);
  assert.ifError((await a.c.from('clothing_items').update({ price: 699.75 }).eq('id', prospect.id)).error);
  const spent = await a.c.rpc('shopping_summary');
  assert.ifError(spent.error);
  assert.equal(spent.data.purchases[0].total, '699.75');
  assert.equal(spent.data.wishlist.length, 0);
  assert.equal((await b.c.rpc('shopping_summary')).data.purchases.length, 0);
  await a.c.from('outfits').delete().eq('id', save.data);
  assert.equal((await readRows(a, 'outfit_schedule')).length, 0);
  assert.equal((await readRows(a, 'outfit_wear_events')).length, 1);
  assert((await a.c.rpc('delete_my_account')).error, 'Account removal must reject remaining private files.');
  console.log('PASS purchase conversion, exact spending, history retention and deletion guard');
}

try {
  await run();
} finally {
  for (const account of accounts.reverse()) await cleanup(account).catch(error => {
    console.error('Cleanup failed for', account.email, error.message);
    process.exitCode = 1;
  });
}
