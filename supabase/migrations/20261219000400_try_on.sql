create table public.personal_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  status text not null default 'uploading' check (status in ('uploading', 'ready', 'deleting')),
  image_path text generated always as (user_id::text || '/' || id::text || '/photo.jpg') stored,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.try_on_results (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  personal_photo_id uuid not null,
  outfit_id uuid,
  item_ids uuid[] not null check (cardinality(item_ids) between 1 and 3),
  item_snapshot jsonb not null check (jsonb_typeof(item_snapshot) = 'array'),
  provider text not null default 'local-fashn',
  status text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed', 'deleting')),
  processing_token uuid,
  processing_error text,
  completed_steps integer not null default 0 check (completed_steps >= 0 and completed_steps <= cardinality(item_ids)),
  image_path text generated always as (user_id::text || '/' || id::text || '/result.jpg') stored,
  saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, personal_photo_id) references public.personal_photos(user_id, id) on delete cascade,
  foreign key (user_id, outfit_id) references public.outfits(user_id, id) on delete set null (outfit_id)
);

create index personal_photos_owner on public.personal_photos (user_id, created_at desc);
create index try_on_results_owner on public.try_on_results (user_id, created_at desc);
create index try_on_results_photo on public.try_on_results (user_id, personal_photo_id);
alter table public.personal_photos enable row level security;
alter table public.try_on_results enable row level security;
revoke all on public.personal_photos, public.try_on_results from anon, authenticated;
grant select, insert, delete on public.personal_photos to authenticated;
grant update (name, status) on public.personal_photos to authenticated;
grant select, delete on public.try_on_results to authenticated;
grant update (status, processing_token, processing_error, completed_steps, saved) on public.try_on_results to authenticated;

create policy "Owners read personal photos" on public.personal_photos for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners upload personal photos" on public.personal_photos for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update personal photos" on public.personal_photos for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners delete personal photos" on public.personal_photos for delete to authenticated using ((select auth.uid()) = user_id);
create policy "Owners read try-on results" on public.try_on_results for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners update try-on results" on public.try_on_results for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners delete try-on results" on public.try_on_results for delete to authenticated using ((select auth.uid()) = user_id);
create trigger try_on_updated before update on public.try_on_results for each row execute function public.touch_profile_updated_at();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personal-photos', 'personal-photos', false, 6291456, array['image/jpeg']),
       ('try-on-results', 'try-on-results', false, 6291456, array['image/jpeg']);

create policy "Owners read private try-on images" on storage.objects for select to authenticated
  using (bucket_id in ('personal-photos', 'try-on-results') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners upload personal image" on storage.objects for insert to authenticated
  with check (bucket_id = 'personal-photos' and exists (select 1 from public.personal_photos p where p.user_id = (select auth.uid()) and p.status <> 'deleting' and p.image_path = storage.objects.name));
create policy "Owners replace personal image" on storage.objects for update to authenticated
  using (bucket_id = 'personal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'personal-photos' and exists (select 1 from public.personal_photos p where p.user_id = (select auth.uid()) and p.status <> 'deleting' and p.image_path = storage.objects.name));
create policy "Owners upload try-on result" on storage.objects for insert to authenticated
  with check (bucket_id = 'try-on-results' and exists (select 1 from public.try_on_results r where r.user_id = (select auth.uid()) and r.status = 'processing' and r.image_path = storage.objects.name));
create policy "Owners replace try-on result" on storage.objects for update to authenticated
  using (bucket_id = 'try-on-results' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'try-on-results' and exists (select 1 from public.try_on_results r where r.user_id = (select auth.uid()) and r.status = 'processing' and r.image_path = storage.objects.name));
create policy "Owners delete private try-on images" on storage.objects for delete to authenticated
  using (bucket_id in ('personal-photos', 'try-on-results') and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.queue_try_on(p_id uuid, p_photo_id uuid, p_item_ids uuid[], p_outfit_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  owned_count integer;
  top_count integer;
  bottom_count integer;
  one_piece_count integer;
  layer_count integer;
  ordered_ids uuid[];
  snapshots jsonb;
  existing public.try_on_results%rowtype;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if coalesce(cardinality(p_item_ids), 0) not between 1 and 3 or cardinality(p_item_ids) <> (select count(distinct item_id) from unnest(p_item_ids) item_id) then
    raise exception 'Choose one to three distinct clothing items.';
  end if;
  if not exists (select 1 from public.personal_photos where id = p_photo_id and user_id = caller and status = 'ready') then
    raise exception 'Select an available personal photo.' using errcode = '42501';
  end if;
  if p_outfit_id is not null and not exists (select 1 from public.outfits where id = p_outfit_id and user_id = caller) then
    raise exception 'Saved outfit is unavailable.' using errcode = '42501';
  end if;
  select count(*), count(*) filter (where category = 'Tops'), count(*) filter (where category = 'Bottoms'),
    count(*) filter (where category = 'One-piece'), count(*) filter (where category in ('Outerwear', 'Formalwear')),
    array_agg(id order by case category when 'Bottoms' then 1 when 'Tops' then 2 when 'One-piece' then 2 else 3 end, id),
    jsonb_agg(jsonb_build_object('id', id, 'name', name, 'category', category) order by case category when 'Bottoms' then 1 when 'Tops' then 2 when 'One-piece' then 2 else 3 end, id)
  into owned_count, top_count, bottom_count, one_piece_count, layer_count, ordered_ids, snapshots
  from (select id, name, category from public.clothing_items where user_id = caller and id = any(p_item_ids)
    and ownership = 'owned' and image_status in ('ready', 'pending', 'processing', 'failed')
    and category in ('Tops', 'Bottoms', 'One-piece', 'Outerwear', 'Formalwear')
    and not (category = 'Formalwear' and name ~* '(suit|tuxedo)' and name !~* '(jacket|blazer)') for share) garments;
  if owned_count <> cardinality(p_item_ids) then raise exception 'One or more selected garments are unavailable for try-on.' using errcode = '42501'; end if;
  if top_count > 1 or bottom_count > 1 or one_piece_count > 1 or layer_count > 1 or (one_piece_count > 0 and (top_count + bottom_count) > 0) then
    raise exception 'Choose one top, one bottom and optionally one outer layer, or a one-piece outfit with an optional layer.';
  end if;
  insert into public.try_on_results (id, user_id, personal_photo_id, outfit_id, item_ids, item_snapshot)
  values (p_id, caller, p_photo_id, p_outfit_id, ordered_ids, snapshots) on conflict (id) do nothing;
  select * into existing from public.try_on_results where id = p_id and user_id = caller;
  if not found or existing.personal_photo_id <> p_photo_id or existing.item_ids <> ordered_ids or existing.outfit_id is distinct from p_outfit_id then
    raise exception 'This preview request cannot be reused.' using errcode = '42501';
  end if;
  return p_id;
end;
$$;
revoke all on function public.queue_try_on(uuid, uuid, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.queue_try_on(uuid, uuid, uuid[], uuid) to authenticated;

create function public.prevent_orphaned_try_on_images()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from storage.objects where bucket_id = (case when tg_table_name = 'personal_photos' then 'personal-photos' else 'try-on-results' end) and name = old.image_path) then
    raise exception 'Remove the private image before deleting this record.';
  end if;
  return old;
end;
$$;
revoke all on function public.prevent_orphaned_try_on_images() from public, anon, authenticated;
create trigger personal_photo_remove_image_first before delete on public.personal_photos for each row execute function public.prevent_orphaned_try_on_images();
create trigger try_on_remove_image_first before delete on public.try_on_results for each row execute function public.prevent_orphaned_try_on_images();

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if exists (select 1 from storage.objects where bucket_id in ('wardrobe', 'personal-photos', 'try-on-results') and (storage.foldername(name))[1] = caller::text) then
    raise exception 'Remove your private images before deleting your account.';
  end if;
  delete from auth.users where id = caller;
end;
$$;
