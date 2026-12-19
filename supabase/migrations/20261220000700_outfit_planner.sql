create table public.outfit_schedule (
  user_id uuid not null references auth.users(id) on delete cascade,
  planned_date date not null,
  outfit_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, planned_date),
  foreign key (user_id, outfit_id) references public.outfits(user_id, id) on delete cascade
);
create index outfit_schedule_outfit on public.outfit_schedule(user_id, outfit_id);

create table public.outfit_wear_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  worn_date date not null,
  outfit_id uuid,
  outfit_snapshot jsonb not null check (jsonb_typeof(outfit_snapshot) = 'object'),
  recorded_at timestamptz not null default now(),
  primary key (user_id, worn_date),
  foreign key (user_id, outfit_id) references public.outfits(user_id, id) on delete set null (outfit_id)
);
create index outfit_wear_outfit on public.outfit_wear_events(user_id, outfit_id);

alter table public.outfit_schedule enable row level security;
alter table public.outfit_wear_events enable row level security;
revoke all on public.outfit_schedule, public.outfit_wear_events from anon, authenticated;
grant select, delete on public.outfit_schedule, public.outfit_wear_events to authenticated;
create policy "Owners read schedule" on public.outfit_schedule for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners remove schedule" on public.outfit_schedule for delete to authenticated using ((select auth.uid()) = user_id);
create policy "Owners read wear history" on public.outfit_wear_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners remove wear history" on public.outfit_wear_events for delete to authenticated using ((select auth.uid()) = user_id);

-- Validate the current saved outfit and lock its pieces while planning or recording a wear.
create function public.planner_outfit_snapshot(p_outfit_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  look public.outfits%rowtype;
  total integer;
  available integer;
  pieces jsonb;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into look from public.outfits where user_id = caller and id = p_outfit_id for share;
  if not found then raise exception 'Saved outfit is unavailable.' using errcode = '42501'; end if;
  select count(*) into total from public.outfit_items where user_id = caller and outfit_id = p_outfit_id;
  select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'category', category, 'color', color, 'swatch', swatch) order by position)
    into available, pieces
  from (
    select garment.id, garment.name, garment.category, garment.color, garment.swatch, link.position
    from public.outfit_items link
    join public.clothing_items garment on garment.user_id = link.user_id and garment.id = link.clothing_item_id
    where link.user_id = caller and link.outfit_id = p_outfit_id and garment.ownership = 'owned'
      and garment.image_status in ('pending', 'processing', 'ready', 'failed')
    order by garment.id for share of garment
  ) current_pieces;
  if total = 0 or available <> total then raise exception 'Every piece must be available in your owned wardrobe.'; end if;
  return jsonb_build_object('signature', look.signature, 'name', look.name, 'style', look.style,
    'occasion', look.occasion, 'rationale', look.rationale, 'items', pieces,
    'missing', case when exists (select 1 from jsonb_array_elements(pieces) item where item->>'category' = 'Shoes') then '[]'::jsonb else '["Shoes"]'::jsonb end);
end;
$$;
revoke all on function public.planner_outfit_snapshot(uuid) from public, anon, authenticated;

create function public.schedule_outfit(p_date date, p_outfit_id uuid, p_replace boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  perform public.planner_outfit_snapshot(p_outfit_id);
  insert into public.outfit_schedule(user_id, planned_date, outfit_id)
    values (caller, p_date, p_outfit_id)
    on conflict (user_id, planned_date) do update set outfit_id = excluded.outfit_id
      where public.outfit_schedule.outfit_id = excluded.outfit_id or coalesce(p_replace, false);
  if not found then raise exception 'This day already has an outfit. Choose Replace plan to change it.'; end if;
end;
$$;

create function public.reschedule_outfit(p_from date, p_to date, p_outfit_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  perform public.planner_outfit_snapshot(p_outfit_id);
  update public.outfit_schedule set planned_date = p_to
    where user_id = caller and planned_date = p_from and outfit_id = p_outfit_id;
  if not found then raise exception 'The original plan has changed. Refresh your calendar.'; end if;
exception when unique_violation then
  raise exception 'The destination day already has a planned outfit.';
end;
$$;

create function public.record_outfit_wear(p_date date, p_outfit_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  snapshot jsonb;
  existing jsonb;
  user_timezone text;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select timezone into user_timezone from public.profiles where user_id = caller;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = user_timezone) then user_timezone := 'UTC'; end if;
  if p_date > (now() at time zone user_timezone)::date then raise exception 'Choose today or an earlier date to record wear.'; end if;
  snapshot := public.planner_outfit_snapshot(p_outfit_id);
  insert into public.outfit_wear_events(user_id, worn_date, outfit_id, outfit_snapshot)
    values (caller, p_date, p_outfit_id, snapshot) on conflict (user_id, worn_date) do nothing;
  if not found then
    select outfit_snapshot into existing from public.outfit_wear_events where user_id = caller and worn_date = p_date for share;
    if existing->>'signature' is distinct from snapshot->>'signature' then
      raise exception 'A worn outfit is already recorded for this day. Remove it before recording another.';
    end if;
  end if;
end;
$$;

revoke all on function public.schedule_outfit(date, uuid, boolean), public.reschedule_outfit(date, date, uuid), public.record_outfit_wear(date, uuid) from public, anon, authenticated;
grant execute on function public.schedule_outfit(date, uuid, boolean), public.reschedule_outfit(date, date, uuid), public.record_outfit_wear(date, uuid) to authenticated;
