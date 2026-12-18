create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  preferred_styles text[] not null default '{}',
  preferred_colors text[] not null default '{}',
  size_preferences jsonb not null default '{}' check (jsonb_typeof(size_preferences) = 'object'),
  timezone text not null default 'Asia/Manila' check (char_length(timezone) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, preferred_styles, preferred_colors, size_preferences, timezone)
  on public.profiles to authenticated;

create policy "Users read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.create_user_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80));
  return new;
end;
$$;
revoke all on function public.create_user_profile() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_user_profile();

insert into public.profiles (user_id, display_name)
select id, left(trim(coalesce(raw_user_meta_data ->> 'display_name', '')), 80)
from auth.users on conflict (user_id) do nothing;

create function public.touch_profile_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_profile_updated_at() from public, anon, authenticated;
create trigger profiles_updated before update on public.profiles
  for each row execute function public.touch_profile_updated_at();

-- Future phases must clean up owned storage objects before deleting an account.
create function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  delete from auth.users where id = caller;
end;
$$;
revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
