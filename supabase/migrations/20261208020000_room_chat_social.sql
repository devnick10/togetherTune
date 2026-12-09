create table public.room_feed_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  kind text not null check (kind in ('message', 'activity')),
  actor_id uuid references public.profiles (id) on delete set null,
  body text,
  activity_type text,
  track_id text references public.tracks (catalog_key) on delete restrict,
  created_at timestamptz not null default now(),
  constraint room_feed_items_shape check (
    (
      kind = 'message'
      and body is not null
      and body = btrim(body)
      and char_length(body) between 1 and 500
      and activity_type is null
      and track_id is null
    )
    or
    (
      kind = 'activity'
      and body is null
      and (
        (activity_type = 'queue_updated' and track_id is null)
        or (
          activity_type in ('playback_started', 'playback_paused', 'playback_resumed')
          and track_id is not null
        )
        or (activity_type = 'playback_stopped' and track_id is null)
      )
    )
  )
);

create index room_feed_items_room_created_idx
  on public.room_feed_items (room_id, created_at desc, id desc);

alter table public.room_feed_items enable row level security;

create policy "Members can view their room feed"
  on public.room_feed_items for select to authenticated
  using (public.is_room_member(room_id));

create table public.room_song_reactions (
  room_id uuid not null references public.rooms (id) on delete cascade,
  track_id text not null references public.tracks (catalog_key) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'dislike', 'replay')),
  created_at timestamptz not null default now(),
  primary key (room_id, track_id, user_id, reaction)
);

create index room_song_reactions_room_track_idx
  on public.room_song_reactions (room_id, track_id);

alter table public.room_song_reactions enable row level security;

create policy "Members can view their room song reactions"
  on public.room_song_reactions for select to authenticated
  using (public.is_room_member(room_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_feed_items'
     ) then
    execute 'alter publication supabase_realtime add table public.room_feed_items';
  end if;
end
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_song_reactions'
     ) then
    execute 'alter publication supabase_realtime add table public.room_song_reactions';
  end if;
end
$$;

create or replace function public.prune_room_feed(p_room_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.room_feed_items
  where id in (
    select id
    from public.room_feed_items
    where room_id = p_room_id
    order by created_at desc, id desc
    offset 200
  );
$$;

create or replace function public.record_room_activity(
  p_room_id uuid,
  p_activity_type text,
  p_actor_id uuid,
  p_track_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_room_id is null or p_activity_type is null then
    return;
  end if;
  if p_activity_type not in (
    'queue_updated',
    'playback_started',
    'playback_paused',
    'playback_resumed',
    'playback_stopped'
  ) then
    raise exception 'invalid_activity_type';
  end if;
  if not exists (select 1 from public.rooms where id = p_room_id) then
    return;
  end if;

  insert into public.room_feed_items (room_id, kind, actor_id, activity_type, track_id)
  values (p_room_id, 'activity', p_actor_id, p_activity_type, p_track_id);

  perform public.prune_room_feed(p_room_id);
end;
$$;

create or replace function public.room_track_is_reactable(p_room_id uuid, p_track_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_playback
    where room_id = p_room_id and track_id = p_track_id
  )
  or exists (
    select 1
    from public.shared_tracks
    where room_id = p_room_id and track_id = p_track_id
  )
  or exists (
    select 1
    from public.playlist_tracks
    where room_id = p_room_id and catalog_key = p_track_id
  );
$$;

create or replace function public.list_room_feed(
  p_room_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  kind text,
  actor_id uuid,
  actor_username text,
  actor_display_name text,
  body text,
  activity_type text,
  track_id text,
  track_title text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := coalesce(p_limit, 30);
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;
  if v_limit < 1 or v_limit > 50 then
    v_limit := 30;
  end if;

  return query
    select
      f.id,
      f.kind,
      f.actor_id,
      p.username,
      p.display_name,
      f.body,
      f.activity_type,
      f.track_id,
      t.title,
      f.created_at
    from public.room_feed_items f
    left join public.profiles p on p.id = f.actor_id
    left join public.tracks t on t.catalog_key = f.track_id
    where f.room_id = p_room_id
      and (
        p_before_created_at is null
        or f.created_at < p_before_created_at
        or (
          f.created_at = p_before_created_at
          and p_before_id is not null
          and f.id < p_before_id
        )
      )
    order by f.created_at desc, f.id desc
    limit v_limit;
end;
$$;

create or replace function public.send_room_message(p_room_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  select status into v_status from public.rooms where id = p_room_id;
  if v_status is null or v_status <> 'active' then
    raise exception 'room_not_active';
  end if;
  if char_length(v_body) not between 1 and 500 then
    raise exception 'invalid_message';
  end if;

  perform public.check_rate_limit('room_chat_message', 20, 60);

  insert into public.room_feed_items (room_id, kind, actor_id, body)
  values (p_room_id, 'message', v_uid, v_body)
  returning id into v_id;

  perform public.prune_room_feed(p_room_id);

  return v_id;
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
    join public.tracks t on t.catalog_key = c.track_id
    group by c.track_id, t.title, t.artist
    order by t.title, c.track_id;
end;
$$;

create or replace function public.list_room_song_reactions(p_room_id uuid)
returns table (
  track_id text,
  reaction text,
  reaction_count integer,
  reacted boolean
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
    select
      r.track_id,
      r.reaction,
      count(*)::integer,
      bool_or(r.user_id = v_uid)
    from public.room_song_reactions r
    where r.room_id = p_room_id
    group by r.track_id, r.reaction
    order by r.track_id, r.reaction;
end;
$$;

create or replace function public.toggle_room_song_reaction(
  p_room_id uuid,
  p_track_id text,
  p_reaction text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  select status into v_status from public.rooms where id = p_room_id;
  if v_status is null or v_status <> 'active' then
    raise exception 'room_not_active';
  end if;
  if p_reaction is null or p_reaction not in ('like', 'dislike', 'replay') then
    raise exception 'invalid_reaction';
  end if;
  if p_track_id is null or char_length(p_track_id) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  if not exists (select 1 from public.tracks where catalog_key = p_track_id) then
    raise exception 'invalid_track';
  end if;
  if not public.room_track_is_reactable(p_room_id, p_track_id) then
    raise exception 'track_not_reactable';
  end if;

  perform public.check_rate_limit('room_song_reaction', 60, 60);

  perform pg_advisory_xact_lock(
    hashtextextended(
      'reaction:' || p_room_id::text || ':' || p_track_id || ':' || v_uid::text,
      8812
    )
  );

  if exists (
    select 1
    from public.room_song_reactions
    where room_id = p_room_id
      and track_id = p_track_id
      and user_id = v_uid
      and reaction = p_reaction
  ) then
    delete from public.room_song_reactions
    where room_id = p_room_id
      and track_id = p_track_id
      and user_id = v_uid
      and reaction = p_reaction;
    return;
  end if;

  if p_reaction = 'like' then
    delete from public.room_song_reactions
    where room_id = p_room_id
      and track_id = p_track_id
      and user_id = v_uid
      and reaction = 'dislike';
  elsif p_reaction = 'dislike' then
    delete from public.room_song_reactions
    where room_id = p_room_id
      and track_id = p_track_id
      and user_id = v_uid
      and reaction = 'like';
  end if;

  insert into public.room_song_reactions (room_id, track_id, user_id, reaction)
  values (p_room_id, p_track_id, v_uid, p_reaction);
end;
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
  elsif p_topic like 'chat:%' then
    v_id := substring(p_topic from length('chat:') + 1);
  else
    return null;
  end if;

  if v_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_id::uuid;
  end if;
  return null;
end;
$$;

create or replace function public.room_queue_record_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.record_room_activity(
      new.room_id,
      'queue_updated',
      coalesce(new.updated_by, auth.uid()),
      null
    );
  elsif tg_op = 'UPDATE' then
    perform public.record_room_activity(
      new.room_id,
      'queue_updated',
      coalesce(new.updated_by, auth.uid()),
      null
    );
  end if;
  return null;
end;
$$;

create or replace function public.room_playback_record_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'playing' and new.track_id is not null then
      perform public.record_room_activity(
        new.room_id,
        'playback_started',
        coalesce(new.updated_by, auth.uid()),
        new.track_id
      );
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'playing' and old.track_id is not null then
      perform public.record_room_activity(
        old.room_id,
        'playback_stopped',
        auth.uid(),
        null
      );
    end if;
    return null;
  end if;

  if new.track_id is not null and new.track_id is distinct from old.track_id then
    if new.status = 'playing' then
      perform public.record_room_activity(
        new.room_id,
        'playback_started',
        coalesce(new.updated_by, auth.uid()),
        new.track_id
      );
    end if;
    return null;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'playing' and new.status = 'paused' then
      perform public.record_room_activity(
        new.room_id,
        'playback_paused',
        coalesce(new.updated_by, auth.uid()),
        new.track_id
      );
    elsif old.status = 'paused' and new.status = 'playing' then
      perform public.record_room_activity(
        new.room_id,
        'playback_resumed',
        coalesce(new.updated_by, auth.uid()),
        new.track_id
      );
    elsif new.status = 'idle' and old.status <> 'idle' then
      perform public.record_room_activity(
        new.room_id,
        'playback_stopped',
        coalesce(new.updated_by, auth.uid()),
        null
      );
    end if;
  end if;

  return null;
end;
$$;

create trigger room_queue_record_activity
  after insert or update on public.room_queue
  for each row execute function public.room_queue_record_activity();

create trigger room_playback_record_activity
  after insert or update or delete on public.room_playback
  for each row execute function public.room_playback_record_activity();

revoke all on table public.room_feed_items from public, anon, authenticated;
revoke all on table public.room_song_reactions from public, anon, authenticated;
grant select on table public.room_feed_items to authenticated;
grant select on table public.room_song_reactions to authenticated;

revoke all on function public.prune_room_feed(uuid) from public, anon, authenticated;
revoke all on function public.record_room_activity(uuid, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.room_track_is_reactable(uuid, text)
  from public, anon, authenticated;
revoke all on function public.room_queue_record_activity()
  from public, anon, authenticated;
revoke all on function public.room_playback_record_activity()
  from public, anon, authenticated;
revoke all on function public.realtime_topic_room_id(text)
  from public, anon, authenticated;

revoke all on function public.list_room_feed(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.send_room_message(uuid, text)
  from public, anon, authenticated;
revoke all on function public.list_room_reactable_tracks(uuid)
  from public, anon, authenticated;
revoke all on function public.list_room_song_reactions(uuid)
  from public, anon, authenticated;
revoke all on function public.toggle_room_song_reaction(uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.list_room_feed(uuid, timestamptz, uuid, integer)
  to authenticated;
grant execute on function public.send_room_message(uuid, text) to authenticated;
grant execute on function public.list_room_reactable_tracks(uuid) to authenticated;
grant execute on function public.list_room_song_reactions(uuid) to authenticated;
grant execute on function public.toggle_room_song_reaction(uuid, text, text)
  to authenticated;
