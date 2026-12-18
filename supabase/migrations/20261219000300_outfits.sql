create table public.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  signature text not null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  style text not null check (char_length(style) <= 80),
  occasion text not null check (char_length(occasion) <= 80),
  rationale text not null check (char_length(rationale) <= 2000),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, signature),
  unique (user_id, id)
);

alter table public.clothing_items add constraint clothing_items_user_id_id_key unique (user_id, id);

create table public.outfit_items (
  outfit_id uuid not null,
  user_id uuid not null,
  clothing_item_id uuid,
  position integer not null check (position between 0 and 5),
  slot text not null,
  item_snapshot jsonb not null check (jsonb_typeof(item_snapshot) = 'object'),
  primary key (outfit_id, position),
  foreign key (user_id, outfit_id) references public.outfits(user_id, id) on delete cascade,
  foreign key (user_id, clothing_item_id) references public.clothing_items(user_id, id) on delete set null (clothing_item_id)
);

create index outfits_owner_created on public.outfits (user_id, created_at desc);
create index outfit_items_owner_clothing on public.outfit_items (user_id, clothing_item_id);
alter table public.outfits enable row level security;
alter table public.outfit_items enable row level security;
revoke all on public.outfits, public.outfit_items from anon, authenticated;
grant select, delete on public.outfits to authenticated;
grant update (name, favorite) on public.outfits to authenticated;
grant select on public.outfit_items to authenticated;
create policy "Owners read saved outfits" on public.outfits for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners edit saved outfits" on public.outfits for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners delete saved outfits" on public.outfits for delete to authenticated using ((select auth.uid()) = user_id);
create policy "Owners read outfit pieces" on public.outfit_items for select to authenticated using ((select auth.uid()) = user_id);

create function public.save_outfit(
  p_item_ids uuid[], p_name text, p_style text, p_occasion text, p_rationale text, p_favorite boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  saved_id uuid;
  composition text;
  owned_count integer;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_item_ids), 0) not between 1 and 6 or
      cardinality(p_item_ids) <> (select count(distinct item_id) from unnest(p_item_ids) as item_id) then
    raise exception 'An outfit must contain one to six distinct clothing items.';
  end if;
  select count(*) into owned_count from (
    select id from public.clothing_items
    where user_id = caller and id = any(p_item_ids) and ownership = 'owned'
      and image_status in ('pending', 'processing', 'ready', 'failed')
      and category <> 'Uncategorized'
    order by id for share
  ) as owned;
  if owned_count <> cardinality(p_item_ids) then
    raise exception 'One or more wardrobe items are unavailable.' using errcode = '42501';
  end if;
  select string_agg(item_id::text, ',' order by item_id) into composition from unnest(p_item_ids) as item_id;
  insert into public.outfits (user_id, signature, name, style, occasion, rationale, favorite)
  values (caller, composition, trim(p_name), p_style, p_occasion, p_rationale, coalesce(p_favorite, false))
  on conflict (user_id, signature) do update set favorite = public.outfits.favorite or excluded.favorite
  returning id into saved_id;

  insert into public.outfit_items (outfit_id, user_id, clothing_item_id, position, slot, item_snapshot)
  select saved_id, caller, garment.id, (requested.ordinality - 1)::integer, garment.category,
    jsonb_build_object('id', garment.id, 'name', garment.name, 'category', garment.category, 'color', garment.color, 'swatch', garment.swatch)
  from unnest(p_item_ids) with ordinality requested(id, ordinality)
  join public.clothing_items garment on garment.id = requested.id and garment.user_id = caller
  on conflict (outfit_id, position) do nothing;
  return saved_id;
end;
$$;
revoke all on function public.save_outfit(uuid[], text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.save_outfit(uuid[], text, text, text, text, boolean) to authenticated;
