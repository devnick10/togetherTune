-- TogetherTune: profiles table, row level security, and automatic profile
-- initialization for new auth users.
--
-- Apply with the Supabase CLI (see supabase/README.md).

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,30}$'),
  constraint profiles_display_name_length check (char_length(display_name) between 1 and 50)
);

comment on table public.profiles is 'Public profile belonging to an auth.users row.';

alter table public.profiles enable row level security;

-- Authenticated users may read profiles so they can render room membership and
-- friendships. Anonymous users get no access.
create policy "Profiles are readable by authenticated users"
  on public.profiles
  for select
  to authenticated
  using (true);

-- Users may update only their own profile.
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Inserts happen through the security-definer trigger below; deletions cascade
-- from auth.users. No direct insert/delete policies are granted.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- Create a profile whenever a new auth user is created. Runs as the table owner
-- so it can bypass RLS, and uses an empty search_path to avoid hijacking.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_username text;
  candidate_username text;
begin
  base_username := lower(
    regexp_replace(split_part(coalesce(new.email, ''), '@', 1), '[^a-zA-Z0-9_]', '', 'g')
  );

  if char_length(base_username) < 3 then
    base_username := 'listener';
  end if;

  base_username := left(base_username, 20);
  candidate_username := base_username || '_' || substr(md5(random()::text), 1, 6);

  -- Retry until the generated username is unique.
  while exists (select 1 from public.profiles where username = candidate_username) loop
    candidate_username := base_username || '_' || substr(md5(random()::text), 1, 8);
  end loop;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    candidate_username,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Listener'
    )
  );

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
