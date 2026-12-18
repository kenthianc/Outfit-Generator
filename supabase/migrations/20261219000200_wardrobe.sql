create table public.clothing_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  ownership text not null default 'owned' check (ownership in ('owned', 'prospective')),
  category text not null default 'Uncategorized' check (category in ('Tops', 'Bottoms', 'Shoes', 'Outerwear', 'Accessories', 'Formalwear', 'One-piece', 'Uncategorized')),
  color text not null default '',
  swatch text not null default '#858585' check (swatch ~ '^#[0-9A-Fa-f]{6}$'),
  brand text not null default '',
  size text not null default '',
  material text not null default '',
  styles text[] not null default '{}',
  occasions text[] not null default '{}',
  original_image_path text generated always as (user_id::text || '/' || id::text || '/original.jpg') stored,
  processed_image_path text generated always as (user_id::text || '/' || id::text || '/processed.png') stored,
  thumbnail_path text generated always as (user_id::text || '/' || id::text || '/thumb.png') stored,
  image_status text not null default 'uploading' check (image_status in ('uploading', 'pending', 'processing', 'ready', 'failed', 'deleting')),
  processing_token uuid,
  processing_started_at timestamptz,
  processing_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index clothing_items_owner_created on public.clothing_items (user_id, created_at desc);
create index clothing_items_owner_category on public.clothing_items (user_id, category);
alter table public.clothing_items enable row level security;
revoke all on public.clothing_items from anon, authenticated;
grant select, insert, delete on public.clothing_items to authenticated;
grant update (name, ownership, category, color, swatch, brand, size, material, styles, occasions,
  image_status, processing_token, processing_started_at, processing_error) on public.clothing_items to authenticated;
create policy "Owners read clothing" on public.clothing_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners add clothing" on public.clothing_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners edit clothing" on public.clothing_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners remove clothing" on public.clothing_items for delete to authenticated using ((select auth.uid()) = user_id);
create trigger clothing_updated before update on public.clothing_items for each row execute function public.touch_profile_updated_at();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 6291456, array['image/jpeg', 'image/png']);

create policy "Owners read wardrobe photos" on storage.objects for select to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners upload wardrobe photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'wardrobe' and exists (
    select 1 from public.clothing_items item where item.user_id = (select auth.uid()) and item.image_status <> 'deleting'
      and storage.objects.name in (item.original_image_path, item.processed_image_path, item.thumbnail_path)
  ));
create policy "Owners replace wardrobe photos" on storage.objects for update to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'wardrobe' and exists (
    select 1 from public.clothing_items item where item.user_id = (select auth.uid()) and item.image_status <> 'deleting'
      and storage.objects.name in (item.original_image_path, item.processed_image_path, item.thumbnail_path)
  ));
create policy "Owners delete wardrobe photos" on storage.objects for delete to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.prevent_orphaned_clothing_photos()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'wardrobe'
    and name in (old.original_image_path, old.processed_image_path, old.thumbnail_path)) then
    raise exception 'Remove clothing photos before deleting the item.';
  end if;
  return old;
end;
$$;
revoke all on function public.prevent_orphaned_clothing_photos() from public, anon, authenticated;
create trigger clothing_remove_photos_first before delete on public.clothing_items
  for each row execute function public.prevent_orphaned_clothing_photos();

-- Refuse deletion while files remain, so the client can remove storage objects through its API first.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'wardrobe' and (storage.foldername(name))[1] = caller::text) then
    raise exception 'Remove wardrobe photos before deleting your account.';
  end if;
  delete from auth.users where id = caller;
end;
$$;
