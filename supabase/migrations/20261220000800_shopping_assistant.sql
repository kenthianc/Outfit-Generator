alter table public.clothing_items
  add column image_fingerprint jsonb check (image_fingerprint is null or jsonb_typeof(image_fingerprint) = 'object');
grant update (image_fingerprint) on public.clothing_items to authenticated;

create table public.shopping_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_item_id uuid not null,
  clothing_item_id uuid,
  name text not null,
  price numeric(12,2) check (price >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  purchased_at timestamptz not null,
  primary key (user_id, source_item_id),
  foreign key (user_id, clothing_item_id) references public.clothing_items(user_id, id) on delete set null (clothing_item_id)
);
create index shopping_purchases_owner_date on public.shopping_purchases(user_id, purchased_at desc);
alter table public.shopping_purchases enable row level security;
revoke all on public.shopping_purchases from anon, authenticated;
grant select, delete on public.shopping_purchases to authenticated;
create policy "Owners read purchase history" on public.shopping_purchases for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners remove archived purchases" on public.shopping_purchases for delete to authenticated
  using ((select auth.uid()) = user_id and clothing_item_id is null);

create function public.sync_shopping_purchase()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.ownership = 'owned' and new.purchased_at is not null then
    insert into public.shopping_purchases(user_id, source_item_id, clothing_item_id, name, price, currency, purchased_at)
    values(new.user_id, new.id, new.id, new.name, new.price, new.currency, new.purchased_at)
    on conflict (user_id, source_item_id) do update set clothing_item_id = excluded.clothing_item_id,
      name = excluded.name, price = excluded.price, currency = excluded.currency, purchased_at = excluded.purchased_at;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_shopping_purchase() from public, anon, authenticated;
create trigger shopping_purchase_sync after insert or update of ownership, purchased_at, name, price, currency on public.clothing_items
  for each row execute function public.sync_shopping_purchase();

insert into public.shopping_purchases(user_id, source_item_id, clothing_item_id, name, price, currency, purchased_at)
select user_id, id, id, name, price, currency, purchased_at from public.clothing_items
where ownership = 'owned' and purchased_at is not null;

create function public.shopping_summary()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  caller uuid := auth.uid();
  zone text;
  month_start timestamptz;
  next_month_start timestamptz;
  purchases jsonb;
  wishlist jsonb;
  recent jsonb;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select timezone into zone from public.profiles where user_id = caller;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = zone) then zone := 'UTC'; end if;
  month_start := date_trunc('month', now() at time zone zone) at time zone zone;
  next_month_start := (date_trunc('month', now() at time zone zone) + interval '1 month') at time zone zone;
  select coalesce(jsonb_agg(to_jsonb(t) order by currency), '[]'::jsonb) into purchases
    from (select currency, count(*) as item_count, count(*) filter (where price is null) as missing_price_count,
       coalesce(sum(price), 0)::text as total,
       coalesce(sum(price) filter (where purchased_at >= month_start and purchased_at < next_month_start), 0)::text as month_total,
       count(*) filter (where price is null and purchased_at >= month_start and purchased_at < next_month_start) as month_missing_price_count
       from public.shopping_purchases where user_id = caller group by currency) t;
  select coalesce(jsonb_agg(to_jsonb(t) order by currency), '[]'::jsonb) into wishlist
    from (select currency, count(*) as item_count, count(*) filter (where price is null) as missing_price_count,
       coalesce(sum(price), 0)::text as total from public.clothing_items where user_id = caller
       and ownership = 'prospective' and image_status <> 'deleting' group by currency) t;
  select coalesce(jsonb_agg(to_jsonb(t) order by purchased_at desc, source_item_id), '[]'::jsonb) into recent
    from (select source_item_id, clothing_item_id, name, price::text, currency, purchased_at
       from public.shopping_purchases where user_id = caller order by purchased_at desc, source_item_id limit 20) t;
  return jsonb_build_object('purchases', purchases, 'wishlist', wishlist, 'recent', recent);
end;
$$;
revoke all on function public.shopping_summary() from public, anon, authenticated;
grant execute on function public.shopping_summary() to authenticated;
