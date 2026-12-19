-- Prospective items share the private clothing image pipeline and retain their identity on purchase.
alter table public.clothing_items
  add column product_url text not null default '' check (char_length(product_url) <= 2000 and (product_url = '' or product_url ~* '^https?://[^[:space:]]+$')),
  add column price numeric(12,2) check (price >= 0),
  add column currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  add column shopping_notes text not null default '' check (char_length(shopping_notes) <= 1000),
  add column purchased_at timestamptz;
grant update (product_url, price, currency, shopping_notes, purchased_at) on public.clothing_items to authenticated;

create or replace function public.save_outfit(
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
    where user_id = caller and id = any(p_item_ids)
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

create or replace function public.queue_try_on(p_id uuid, p_photo_id uuid, p_item_ids uuid[], p_outfit_id uuid default null)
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
    and image_status in ('ready', 'pending', 'processing', 'failed')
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

