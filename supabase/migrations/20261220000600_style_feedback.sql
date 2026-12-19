create table public.outfit_feedback (
  user_id uuid not null references auth.users(id) on delete cascade,
  signature text not null,
  item_ids uuid[] not null check (cardinality(item_ids) between 1 and 6),
  reaction text not null check (reaction in ('like', 'dislike')),
  updated_at timestamptz not null default now(),
  primary key (user_id, signature)
);

alter table public.outfit_feedback enable row level security;
revoke all on public.outfit_feedback from anon, authenticated;
grant select on public.outfit_feedback to authenticated;
create policy "Owners read outfit feedback" on public.outfit_feedback for select to authenticated
  using ((select auth.uid()) = user_id);

create function public.set_outfit_feedback(p_item_ids uuid[], p_reaction text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  composition text;
  ordered_ids uuid[];
  item_count integer;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if coalesce(cardinality(p_item_ids), 0) not between 1 and 6 or
     cardinality(p_item_ids) <> (select count(distinct id) from unnest(p_item_ids) as id) then
    raise exception 'Choose one to six distinct clothing items.';
  end if;
  select array_agg(id order by id), string_agg(id::text, ',' order by id)
    into ordered_ids, composition from unnest(p_item_ids) as id;
  if p_reaction is null then
    delete from public.outfit_feedback where user_id = caller and signature = composition;
    return;
  end if;
  if p_reaction not in ('like', 'dislike') then raise exception 'Invalid reaction.'; end if;
  select count(*) into item_count from (
    select id from public.clothing_items where user_id = caller and id = any(ordered_ids)
      and image_status in ('pending', 'processing', 'ready', 'failed') and category <> 'Uncategorized'
    order by id for share
  ) available;
  if item_count <> cardinality(ordered_ids) then
    raise exception 'One or more selected items are unavailable.' using errcode = '42501';
  end if;
  insert into public.outfit_feedback(user_id, signature, item_ids, reaction)
    values(caller, composition, ordered_ids, p_reaction)
    on conflict (user_id, signature) do update set reaction = excluded.reaction, updated_at = now();
end;
$$;
revoke all on function public.set_outfit_feedback(uuid[], text) from public, anon, authenticated;
grant execute on function public.set_outfit_feedback(uuid[], text) to authenticated;
