alter table public.tracks alter column title drop not null;
alter table public.tracks alter column duration_ms drop not null;
alter table public.tracks drop constraint if exists tracks_duration_ms_check;
alter table public.tracks drop constraint if exists tracks_metadata_shape;
alter table public.tracks drop constraint if exists tracks_provider_check;

alter table public.tracks
  add constraint tracks_provider_check check (provider in ('sample', 'audius')),
  add constraint tracks_metadata_shape check (
    (
      provider = 'sample'
      and title is not null
      and btrim(title) <> ''
      and duration_ms is not null
      and duration_ms > 0
    )
    or
    (
      provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null
    )
  );

alter table public.playlist_tracks alter column title drop not null;
alter table public.playlist_tracks alter column duration_ms drop not null;
alter table public.playlist_tracks drop constraint if exists playlist_tracks_duration_ms_check;
alter table public.playlist_tracks drop constraint if exists playlist_tracks_metadata_shape;
alter table public.playlist_tracks drop constraint if exists playlist_tracks_provider_check;

alter table public.playlist_tracks
  add constraint playlist_tracks_provider_check check (provider in ('sample', 'audius')),
  add constraint playlist_tracks_metadata_shape check (
    (
      provider = 'sample'
      and title is not null
      and btrim(title) <> ''
      and duration_ms is not null
      and duration_ms > 0
    )
    or
    (
      provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null
    )
  );

create or replace function public.track_provider_for_catalog_key(p_catalog_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_catalog_key like 'audius:%' then 'audius'
    else 'sample'
  end;
$$;

create or replace function public.ensure_track_reference(
  p_provider text,
  p_catalog_key text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_catalog_key is null or char_length(p_catalog_key) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  if p_provider = 'audius' then
    if p_catalog_key !~ '^audius:[A-Za-z0-9]+$' then
      raise exception 'invalid_track';
    end if;
    insert into public.tracks (catalog_key, provider, title, artist, duration_ms, artwork_url)
    values (p_catalog_key, 'audius', null, null, null, null)
    on conflict (catalog_key) do nothing;
    if not exists (
      select 1 from public.tracks
      where catalog_key = p_catalog_key and provider = 'audius'
    ) then
      raise exception 'invalid_track';
    end if;
    return p_catalog_key;
  end if;
  if p_provider = 'sample' then
    if not exists (
      select 1 from public.tracks
      where catalog_key = p_catalog_key and provider = 'sample'
    ) then
      raise exception 'invalid_track';
    end if;
    return p_catalog_key;
  end if;
  raise exception 'invalid_track';
end;
$$;

create or replace function public.ensure_track_reference_for_key(p_catalog_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.ensure_track_reference(
    public.track_provider_for_catalog_key(p_catalog_key),
    p_catalog_key
  );
end;
$$;

revoke all on function public.track_provider_for_catalog_key(text)
  from public, anon, authenticated;
revoke all on function public.ensure_track_reference(text, text)
  from public, anon, authenticated;
revoke all on function public.ensure_track_reference_for_key(text)
  from public, anon, authenticated;

create or replace function public.validate_playback_track()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.track_id is not null then
    perform public.ensure_track_reference_for_key(new.track_id);
  end if;
  return new;
end;
$$;

create or replace function public.update_room_playback(
  p_room_id uuid,
  p_expected_revision bigint,
  p_status text,
  p_track_id text default null,
  p_position_ms integer default 0,
  p_seek boolean default false
)
returns public.room_playback
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room_status text;
  v_row public.room_playback;
  v_new_position integer := p_position_ms;
  v_new_track text := p_track_id;
  v_duration integer;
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

  if p_status is null or p_status not in ('idle', 'playing', 'paused') then
    raise exception 'invalid_status';
  end if;
  if p_track_id is not null then
    if char_length(p_track_id) not between 1 and 200 then
      raise exception 'invalid_track';
    end if;
    perform public.ensure_track_reference_for_key(p_track_id);
  end if;
  if p_position_ms is null or p_position_ms < 0 or p_position_ms > 43200000 then
    raise exception 'invalid_position';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select * into v_row from public.room_playback where room_id = p_room_id for update;

  if v_row.room_id is null then
    if p_expected_revision <> 0 then
      raise exception 'revision_conflict';
    end if;

    if v_new_track is not null then
      select duration_ms into v_duration
        from public.tracks where catalog_key = v_new_track;
      if v_duration is not null and v_new_position > v_duration then
        raise exception 'invalid_position';
      end if;
    end if;

    insert into public.room_playback (room_id, revision, status, track_id, position_ms, updated_by)
    values (p_room_id, 1, p_status, v_new_track, v_new_position, v_uid)
    returning * into v_row;
    return v_row;
  end if;

  if v_row.revision <> p_expected_revision then
    raise exception 'revision_conflict';
  end if;

  if p_track_id is not null then
    v_new_position := p_position_ms;
  else
    v_new_track := v_row.track_id;
    if not p_seek then
      v_new_position := v_row.position_ms;
    end if;
  end if;

  if v_new_track is not null then
    select duration_ms into v_duration
      from public.tracks where catalog_key = v_new_track;
    if v_duration is not null and v_new_position > v_duration then
      raise exception 'invalid_position';
    end if;
  end if;

  update public.room_playback
  set status = p_status, track_id = v_new_track, position_ms = v_new_position
  where room_id = p_room_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.enqueue_track(
  p_room_id uuid,
  p_expected_revision bigint,
  p_track_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room_status text;
  v_row public.room_queue;
  v_count integer;
  v_next_position integer;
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

  if p_track_id is null or char_length(p_track_id) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  perform public.ensure_track_reference_for_key(p_track_id);

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select count(*) into v_count from public.shared_tracks where room_id = p_room_id;
  if v_count >= 50 then
    raise exception 'queue_full';
  end if;

  select * into v_row from public.room_queue where room_id = p_room_id for update;
  if v_row.room_id is null then
    if p_expected_revision <> 0 then
      raise exception 'queue_revision_conflict';
    end if;
    insert into public.room_queue (room_id, revision, updated_by)
    values (p_room_id, 1, v_uid);
  else
    if v_row.revision <> p_expected_revision then
      raise exception 'queue_revision_conflict';
    end if;
    update public.room_queue set revision = v_row.revision where room_id = p_room_id;
  end if;

  select coalesce(max(position), 0) + 1 into v_next_position
    from public.shared_tracks where room_id = p_room_id;

  insert into public.shared_tracks (room_id, track_id, added_by, position)
  values (p_room_id, p_track_id, v_uid, v_next_position);

  return public.queue_snapshot(p_room_id);
end;
$$;

create or replace function public.enqueue_track_next(
  p_room_id uuid,
  p_expected_revision bigint,
  p_track_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room_status text;
  v_row public.room_queue;
  v_count integer;
  v_current_track_id text;
  v_insert_after integer;
  v_next_position integer;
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

  if p_track_id is null or char_length(p_track_id) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  perform public.ensure_track_reference_for_key(p_track_id);

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select count(*) into v_count from public.shared_tracks where room_id = p_room_id;
  if v_count >= 50 then
    raise exception 'queue_full';
  end if;

  select * into v_row from public.room_queue where room_id = p_room_id for update;
  if v_row.room_id is null then
    if p_expected_revision <> 0 then
      raise exception 'queue_revision_conflict';
    end if;
    insert into public.room_queue (room_id, revision, updated_by)
    values (p_room_id, 1, v_uid);
  else
    if v_row.revision <> p_expected_revision then
      raise exception 'queue_revision_conflict';
    end if;
    update public.room_queue set revision = v_row.revision where room_id = p_room_id;
  end if;

  select track_id into v_current_track_id
    from public.room_playback
    where room_id = p_room_id;

  if v_current_track_id is not null then
    select min(position) into v_insert_after
      from public.shared_tracks
      where room_id = p_room_id and track_id = v_current_track_id;
  end if;

  if v_insert_after is null then
    update public.shared_tracks
      set position = position + 1
      where room_id = p_room_id;
    v_next_position := 1;
  else
    update public.shared_tracks
      set position = position + 1
      where room_id = p_room_id and position > v_insert_after;
    v_next_position := v_insert_after + 1;
  end if;

  insert into public.shared_tracks (room_id, track_id, added_by, position)
  values (p_room_id, p_track_id, v_uid, v_next_position);

  return public.queue_snapshot(p_room_id);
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

  perform public.ensure_track_reference(p_provider, p_catalog_key);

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

create or replace function public.list_room_reactable_tracks(p_room_id uuid)
returns table (
  track_id text,
  title text,
  artist text,
  sources text[]
)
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

  return query
    with candidates as (
      select rp.track_id, 'Now playing'::text as source
      from public.room_playback rp
      where rp.room_id = p_room_id and rp.track_id is not null
      union
      select st.track_id, 'Queue'::text as source
      from public.shared_tracks st
      where st.room_id = p_room_id
      union
      select pt.catalog_key, ('Playlist: ' || p.name)::text as source
      from public.playlist_tracks pt
      join public.playlists p on p.id = pt.playlist_id
      where pt.room_id = p_room_id
    )
    select
      c.track_id,
      t.title,
      t.artist,
      array_agg(distinct c.source order by c.source) as sources
    from candidates c
    left join public.tracks t on t.catalog_key = c.track_id
    group by c.track_id, t.title, t.artist
    order by coalesce(t.title, c.track_id), c.track_id;
end;
$$;

create or replace function public.list_recent_listening(p_limit integer default 20)
returns table (
  id uuid,
  room_id uuid,
  track_id text,
  track_title text,
  duration_ms integer,
  started_at timestamptz,
  ended_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := p_limit;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if v_limit is null or v_limit < 1 or v_limit > 100 then
    v_limit := 20;
  end if;

  return query
    select h.id, h.room_id, h.track_id, t.title, t.duration_ms, h.started_at, h.ended_at
    from public.listening_history h
    left join public.tracks t on t.catalog_key = h.track_id
    where h.user_id = v_uid
    order by h.started_at desc
    limit v_limit;
end;
$$;

grant execute on function public.update_room_playback(uuid, bigint, text, text, integer, boolean)
  to authenticated;
grant execute on function public.enqueue_track(uuid, bigint, text) to authenticated;
grant execute on function public.enqueue_track_next(uuid, bigint, text) to authenticated;
grant execute on function public.add_playlist_track(uuid, bigint, uuid, text, text) to authenticated;
grant execute on function public.list_room_reactable_tracks(uuid) to authenticated;
grant execute on function public.list_recent_listening(integer) to authenticated;
