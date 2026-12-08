alter table public.tracks add column if not exists artwork_url text;

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint playlists_name_length check (char_length(name) between 1 and 60),
  constraint playlists_name_trimmed check (name = btrim(name)),
  constraint playlists_id_room_unique unique (id, room_id)
);

comment on table public.playlists is
  'Room-owned playlists. Every member can create, rename, delete, and edit them.';

create unique index playlists_room_name_unique
  on public.playlists (room_id, lower(name));

create index playlists_room_created_idx
  on public.playlists (room_id, created_at, id);

create trigger playlists_set_updated_at
  before update on public.playlists
  for each row execute function public.set_updated_at();

create table public.playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null,
  room_id uuid not null,
  position integer not null check (position >= 1),
  provider text not null,
  catalog_key text not null,
  title text not null,
  artist text,
  duration_ms integer not null check (duration_ms > 0),
  artwork_url text,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint playlist_tracks_playlist_room_fkey
    foreign key (playlist_id, room_id)
    references public.playlists (id, room_id)
    on delete cascade,
  constraint playlist_tracks_track_fkey
    foreign key (provider, catalog_key)
    references public.tracks (provider, catalog_key),
  constraint playlist_tracks_position_unique
    unique (playlist_id, position)
    deferrable initially deferred
);

comment on table public.playlist_tracks is
  'Ordered playlist entries with provider metadata snapshotted from the track catalog.';

create index playlist_tracks_playlist_position_idx
  on public.playlist_tracks (playlist_id, position, created_at, id);

create index playlist_tracks_room_idx
  on public.playlist_tracks (room_id);

create table public.room_playlist_state (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  revision bigint not null default 0,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on column public.room_playlist_state.revision is
  'Monotonically increasing per room. Every playlist mutation requires the expected revision.';

alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.room_playlist_state enable row level security;

create policy "Members can view their room playlists"
  on public.playlists for select to authenticated
  using (public.is_room_member(room_id));

create policy "Members can view their room playlist tracks"
  on public.playlist_tracks for select to authenticated
  using (public.is_room_member(room_id));

create policy "Members can view their room playlist revision"
  on public.room_playlist_state for select to authenticated
  using (public.is_room_member(room_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_playlist_state'
     ) then
    execute 'alter publication supabase_realtime add table public.room_playlist_state';
  end if;
end
$$;

create or replace function public.realtime_topic_room_id(p_topic text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_id text;
begin
  if p_topic is null then
    return null;
  end if;

  if p_topic like 'presence:room:%' then
    v_id := substring(p_topic from length('presence:room:') + 1);
  elsif p_topic like 'playback:%' then
    v_id := substring(p_topic from length('playback:') + 1);
  elsif p_topic like 'queue:%' then
    v_id := substring(p_topic from length('queue:') + 1);
  elsif p_topic like 'playlists:%' then
    v_id := substring(p_topic from length('playlists:') + 1);
  elsif p_topic like 'room:%' then
    v_id := substring(p_topic from length('room:') + 1);
  else
    return null;
  end if;

  if v_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_id::uuid;
  end if;
  return null;
end;
$$;

revoke all on function public.realtime_topic_room_id(text) from public, anon, authenticated;

create or replace function public.begin_playlist_mutation(
  p_room_id uuid,
  p_expected_revision bigint
)
returns public.room_playlist_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room_status text;
  v_row public.room_playlist_state;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  select status into v_room_status from public.rooms where id = p_room_id;
  if v_room_status is null or v_room_status <> 'active' then
    raise exception 'room_not_active';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'playlist_revision_conflict';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select * into v_row
    from public.room_playlist_state
    where room_id = p_room_id
    for update;

  if not found then
    if p_expected_revision <> 0 then
      raise exception 'playlist_revision_conflict';
    end if;
    insert into public.room_playlist_state (room_id, revision, updated_by)
    values (p_room_id, 1, v_uid)
    returning * into v_row;
  else
    if v_row.revision <> p_expected_revision then
      raise exception 'playlist_revision_conflict';
    end if;
    update public.room_playlist_state
      set revision = v_row.revision + 1,
          updated_by = v_uid,
          updated_at = now()
      where room_id = p_room_id
      returning * into v_row;
  end if;

  return v_row;
end;
$$;

create or replace function public.playlist_snapshot(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  return (
    select jsonb_build_object(
      'revision', coalesce(s.revision, 0),
      'playlists', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', p.id,
              'name', p.name,
              'created_by', p.created_by,
              'created_by_name', cb.display_name,
              'created_at', p.created_at,
              'updated_at', p.updated_at,
              'tracks', coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', pt.id,
                      'position', pt.position,
                      'provider', pt.provider,
                      'catalog_key', pt.catalog_key,
                      'title', pt.title,
                      'artist', pt.artist,
                      'duration_ms', pt.duration_ms,
                      'artwork_url', pt.artwork_url,
                      'added_by', pt.added_by,
                      'added_by_name', ab.display_name,
                      'created_at', pt.created_at
                    ) order by pt.position, pt.created_at, pt.id
                  )
                  from public.playlist_tracks pt
                  left join public.profiles ab on ab.id = pt.added_by
                  where pt.playlist_id = p.id
                ),
                '[]'::jsonb
              )
            ) order by p.created_at, p.id
          )
          from public.playlists p
          left join public.profiles cb on cb.id = p.created_by
          where p.room_id = p_room_id
        ),
        '[]'::jsonb
      )
    )
    from (values (1)) as _seed(x)
    left join public.room_playlist_state s on s.room_id = p_room_id
  );
end;
$$;

create or replace function public.get_room_playlists(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.create_playlist(
  p_room_id uuid,
  p_expected_revision bigint,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(p_name);
  v_state public.room_playlist_state;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_playlist_name';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  select count(*) into v_count
    from public.playlists
    where room_id = p_room_id;
  if v_count >= 20 then
    raise exception 'playlist_limit_reached';
  end if;
  if exists (
    select 1 from public.playlists
    where room_id = p_room_id and lower(name) = lower(v_name)
  ) then
    raise exception 'duplicate_playlist_name';
  end if;

  insert into public.playlists (room_id, name, created_by)
  values (p_room_id, v_name, v_uid);

  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.rename_playlist(
  p_room_id uuid,
  p_expected_revision bigint,
  p_playlist_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(p_name);
  v_state public.room_playlist_state;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_playlist_name';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  if not exists (
    select 1 from public.playlists
    where id = p_playlist_id and room_id = p_room_id
  ) then
    raise exception 'playlist_not_found';
  end if;
  if exists (
    select 1 from public.playlists
    where room_id = p_room_id
      and id <> p_playlist_id
      and lower(name) = lower(v_name)
  ) then
    raise exception 'duplicate_playlist_name';
  end if;

  update public.playlists
  set name = v_name
  where id = p_playlist_id and room_id = p_room_id;

  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.delete_playlist(
  p_room_id uuid,
  p_expected_revision bigint,
  p_playlist_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state public.room_playlist_state;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  if not exists (
    select 1 from public.playlists
    where id = p_playlist_id and room_id = p_room_id
  ) then
    raise exception 'playlist_not_found';
  end if;

  delete from public.playlists
  where id = p_playlist_id and room_id = p_room_id;

  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.add_playlist_track(
  p_room_id uuid,
  p_expected_revision bigint,
  p_playlist_id uuid,
  p_provider text,
  p_catalog_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state public.room_playlist_state;
  v_track public.tracks;
  v_count integer;
  v_next_position integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;
  if p_provider is null or char_length(p_provider) not between 1 and 50 then
    raise exception 'invalid_track';
  end if;
  if p_catalog_key is null or char_length(p_catalog_key) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;

  select * into v_track
    from public.tracks
    where provider = p_provider and catalog_key = p_catalog_key;
  if v_track.catalog_key is null then
    raise exception 'invalid_track';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  if not exists (
    select 1 from public.playlists
    where id = p_playlist_id and room_id = p_room_id
  ) then
    raise exception 'playlist_not_found';
  end if;

  select count(*) into v_count
    from public.playlist_tracks
    where playlist_id = p_playlist_id and room_id = p_room_id;
  if v_count >= 100 then
    raise exception 'playlist_track_limit_reached';
  end if;

  select coalesce(max(position), 0) + 1 into v_next_position
    from public.playlist_tracks
    where playlist_id = p_playlist_id and room_id = p_room_id;

  insert into public.playlist_tracks (
    playlist_id,
    room_id,
    position,
    provider,
    catalog_key,
    title,
    artist,
    duration_ms,
    artwork_url,
    added_by
  ) values (
    p_playlist_id,
    p_room_id,
    v_next_position,
    v_track.provider,
    v_track.catalog_key,
    v_track.title,
    v_track.artist,
    v_track.duration_ms,
    v_track.artwork_url,
    v_uid
  );

  update public.playlists
  set updated_at = now()
  where id = p_playlist_id and room_id = p_room_id;

  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.remove_playlist_track(
  p_room_id uuid,
  p_expected_revision bigint,
  p_playlist_id uuid,
  p_track_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state public.room_playlist_state;
  v_position integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  if not exists (
    select 1 from public.playlists
    where id = p_playlist_id and room_id = p_room_id
  ) then
    raise exception 'playlist_not_found';
  end if;

  select position into v_position
    from public.playlist_tracks
    where id = p_track_id
      and playlist_id = p_playlist_id
      and room_id = p_room_id
    for update;
  if v_position is null then
    raise exception 'playlist_track_not_found';
  end if;

  delete from public.playlist_tracks
  where id = p_track_id and playlist_id = p_playlist_id and room_id = p_room_id;

  update public.playlist_tracks
  set position = position - 1
  where playlist_id = p_playlist_id
    and room_id = p_room_id
    and position > v_position;

  update public.playlists
  set updated_at = now()
  where id = p_playlist_id and room_id = p_room_id;

  return public.playlist_snapshot(p_room_id);
end;
$$;

create or replace function public.reorder_playlist_tracks(
  p_room_id uuid,
  p_expected_revision bigint,
  p_playlist_id uuid,
  p_ordered_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state public.room_playlist_state;
  v_count integer;
  v_distinct integer;
  v_found integer;
  i integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  v_state := public.begin_playlist_mutation(p_room_id, p_expected_revision);

  if not exists (
    select 1 from public.playlists
    where id = p_playlist_id and room_id = p_room_id
  ) then
    raise exception 'playlist_not_found';
  end if;

  select count(*) into v_count
    from public.playlist_tracks
    where playlist_id = p_playlist_id and room_id = p_room_id;

  if p_ordered_ids is null or cardinality(p_ordered_ids) is distinct from v_count then
    raise exception 'invalid_order';
  end if;

  select count(*) into v_distinct
    from (select distinct x from unnest(p_ordered_ids) as u(x)) as d;
  if v_distinct <> v_count then
    raise exception 'invalid_order';
  end if;

  select count(*) into v_found
    from public.playlist_tracks
    where playlist_id = p_playlist_id
      and room_id = p_room_id
      and id = any(p_ordered_ids);
  if v_found <> v_count then
    raise exception 'invalid_order';
  end if;

  for i in 1 .. v_count loop
    if p_ordered_ids[i] is null then
      raise exception 'invalid_order';
    end if;
    update public.playlist_tracks
    set position = i
    where id = p_ordered_ids[i]
      and playlist_id = p_playlist_id
      and room_id = p_room_id;
  end loop;

  update public.playlists
  set updated_at = now()
  where id = p_playlist_id and room_id = p_room_id;

  return public.playlist_snapshot(p_room_id);
end;
$$;

revoke all on function public.begin_playlist_mutation(uuid, bigint)
  from public, anon, authenticated;
revoke all on function public.playlist_snapshot(uuid)
  from public, anon, authenticated;

grant execute on function public.get_room_playlists(uuid) to authenticated;
grant execute on function public.create_playlist(uuid, bigint, text) to authenticated;
grant execute on function public.rename_playlist(uuid, bigint, uuid, text) to authenticated;
grant execute on function public.delete_playlist(uuid, bigint, uuid) to authenticated;
grant execute on function public.add_playlist_track(uuid, bigint, uuid, text, text) to authenticated;
grant execute on function public.remove_playlist_track(uuid, bigint, uuid, uuid) to authenticated;
grant execute on function public.reorder_playlist_tracks(uuid, bigint, uuid, uuid[])
  to authenticated;

revoke all on table public.playlists from public, anon, authenticated;
revoke all on table public.playlist_tracks from public, anon, authenticated;
revoke all on table public.room_playlist_state from public, anon, authenticated;

grant select on table public.playlists to authenticated;
grant select on table public.playlist_tracks to authenticated;
grant select on table public.room_playlist_state to authenticated;
