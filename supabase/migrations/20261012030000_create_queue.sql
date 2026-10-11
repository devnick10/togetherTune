-- TogetherTune Milestone 6: per-room shared queue with deterministic ordering
-- and optimistic concurrency.
--
-- The queue mirrors the Milestone 5 playback pattern: a per-room REVISION guards
-- every mutation so stale concurrent updates are rejected, and all writes go
-- through SECURITY DEFINER RPCs. The per-room advisory lock (same seed 8812 as
-- membership and playback) serializes read-then-write, so dense POSITION values
-- can be rewritten safely inside a transaction.
--
-- The TRACKS catalog is the supported sample-audio source. Playback and queue
-- entries reference it so invalid track identifiers are rejected in the database.

---------------------------------------------------------------------
-- Track catalog
---------------------------------------------------------------------

create table public.tracks (
  catalog_key text primary key,
  provider text not null,
  title text not null,
  artist text,
  duration_ms integer not null check (duration_ms > 0),
  created_at timestamptz not null default now(),
  constraint tracks_provider_key unique (provider, catalog_key)
);

comment on table public.tracks is
  'Playable catalog. Sample audio is the only provider for Milestone 6.';

-- Idempotent seed; keys are the same ids the shared package exposes.
insert into public.tracks (catalog_key, provider, title, artist, duration_ms) values
  ('sample-tone-220', 'sample', 'Deep tone (220 Hz)', null, 120000),
  ('sample-tone-440', 'sample', 'Middle tone (440 Hz)', null, 120000),
  ('sample-tone-660', 'sample', 'Bright tone (660 Hz)', null, 120000)
on conflict (catalog_key) do nothing;

---------------------------------------------------------------------
-- Queue revision rows (one per room)
---------------------------------------------------------------------

create table public.room_queue (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  revision bigint not null default 0,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on column public.room_queue.revision is
  'Monotonically increasing per room. Every queue mutation requires the expected revision.';

create or replace function public.bump_queue_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger room_queue_bump_revision
  before update on public.room_queue
  for each row execute function public.bump_queue_revision();

---------------------------------------------------------------------
-- Queue entries
---------------------------------------------------------------------

create table public.shared_tracks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  track_id text not null references public.tracks (catalog_key),
  added_by uuid not null references public.profiles (id) on delete cascade,
  position integer not null check (position >= 1),
  created_at timestamptz not null default now()
);

comment on table public.shared_tracks is
  'Shared queue entries. Order is deterministic: position, then created_at, then id.';
comment on column public.shared_tracks.position is
  'Dense 1..n ordering, maintained transactionally under the per-room advisory lock.';

create index shared_tracks_room_position_idx
  on public.shared_tracks (room_id, position);

---------------------------------------------------------------------
-- A playback row may only reference catalog tracks. This closes the
-- database boundary for any future write path (the RPC also validates).
---------------------------------------------------------------------

create or replace function public.validate_playback_track()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.track_id is not null and not exists (
    select 1 from public.tracks where catalog_key = new.track_id
  ) then
    raise exception 'invalid_track';
  end if;
  return new;
end;
$$;

create trigger room_playback_validate_track
  before insert or update of track_id on public.room_playback
  for each row execute function public.validate_playback_track();

---------------------------------------------------------------------
-- Row Level Security
---------------------------------------------------------------------

alter table public.tracks enable row level security;
alter table public.room_queue enable row level security;
alter table public.shared_tracks enable row level security;

-- The catalog is readable by any signed-in user; it holds no private data.
create policy "Signed-in users can browse tracks"
  on public.tracks for select to authenticated
  using (true);

-- Queue rows are readable only by active members; writes via RPCs only.
create policy "Members can view their room queue revision"
  on public.room_queue for select to authenticated
  using (public.is_room_member(room_id));

create policy "Members can view their room queue entries"
  on public.shared_tracks for select to authenticated
  using (public.is_room_member(room_id));

-- Broadcast the queue revision row on every mutation so connected members
-- refetch the snapshot. Reordering/removal rewrite multiple rows, so a single
-- revision event is more reliable than many positional row events.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_queue'
     ) then
    execute 'alter publication supabase_realtime add table public.room_queue';
  end if;
end
$$;

---------------------------------------------------------------------
-- Shared snapshot helper
-- Member-gated so it cannot leak another room's queue via direct calls.
---------------------------------------------------------------------

create or replace function public.queue_snapshot(p_room_id uuid)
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
      'revision', coalesce(q.revision, 0),
      'entries', coalesce(
        (
          select jsonb_agg(jsonb_build_object(
              'id', t.id,
              'position', t.position,
              'track_id', t.track_id,
              'added_by', t.added_by,
              'created_at', t.created_at
            ) order by t.position, t.created_at, t.id)
          from public.shared_tracks t
          where t.room_id = p_room_id
        ),
        '[]'::jsonb
      )
    )
    from (values (1)) as _seed(x)
    left join public.room_queue q on q.room_id = p_room_id
  );
end;
$$;

---------------------------------------------------------------------
-- RPC: read the queue snapshot (idle baseline: revision 0, no entries)
---------------------------------------------------------------------

create or replace function public.get_room_queue(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.queue_snapshot(p_room_id);
end;
$$;

---------------------------------------------------------------------
-- RPC: append a catalog track
---------------------------------------------------------------------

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
  if not exists (select 1 from public.tracks where catalog_key = p_track_id) then
    raise exception 'invalid_track';
  end if;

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

---------------------------------------------------------------------
-- RPC: remove an entry (renumber densely so ordering has no gaps)
--
-- Removing an entry NEVER touches playback. If the removed entry is the queue
-- entry of the currently playing track, playback continues unchanged:
-- room_playback.track_id (not the queue) is authoritative for what is playing,
-- and the queue is a wishlist whose entries are independent of it. Replaying a
-- removed track by id (e.g. from a stale "play" click) is still valid because
-- the catalog id itself is what the playback RPC validates. DB test q13 asserts
-- that playback is untouched when the playing entry is removed.
---------------------------------------------------------------------

create or replace function public.remove_queue_entry(
  p_room_id uuid,
  p_expected_revision bigint,
  p_entry_id uuid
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
  v_position integer;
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

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select * into v_row from public.room_queue where room_id = p_room_id for update;
  if v_row.room_id is null then
    raise exception 'unknown_entry';
  end if;
  if v_row.revision <> p_expected_revision then
    raise exception 'queue_revision_conflict';
  end if;

  select position into v_position
    from public.shared_tracks
    where room_id = p_room_id and id = p_entry_id
    for update;
  if v_position is null then
    raise exception 'unknown_entry';
  end if;

  delete from public.shared_tracks where room_id = p_room_id and id = p_entry_id;

  update public.shared_tracks
    set position = position - 1
    where room_id = p_room_id and position > v_position;

  update public.room_queue set revision = v_row.revision where room_id = p_room_id;

  return public.queue_snapshot(p_room_id);
end;
$$;

---------------------------------------------------------------------
-- RPC: reorder to an exact permutation of the current entry ids
---------------------------------------------------------------------

create or replace function public.reorder_queue(
  p_room_id uuid,
  p_expected_revision bigint,
  p_ordered_ids uuid[]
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

  select status into v_room_status from public.rooms where id = p_room_id;
  if v_room_status is null or v_room_status <> 'active' then
    raise exception 'room_not_active';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select * into v_row from public.room_queue where room_id = p_room_id for update;
  if v_row.room_id is null then
    raise exception 'invalid_order';
  end if;
  if v_row.revision <> p_expected_revision then
    raise exception 'queue_revision_conflict';
  end if;

  select count(*) into v_count from public.shared_tracks where room_id = p_room_id;

  if p_ordered_ids is null or cardinality(p_ordered_ids) is distinct from v_count then
    raise exception 'invalid_order';
  end if;

  select count(*) into v_distinct
    from (select distinct x from unnest(p_ordered_ids) as u(x)) as d;
  if v_distinct <> v_count then
    raise exception 'invalid_order';
  end if;

  select count(*) into v_found
    from public.shared_tracks
    where room_id = p_room_id and id = any(p_ordered_ids);
  if v_found <> v_count then
    raise exception 'invalid_order';
  end if;

  for i in 1 .. v_count loop
    if p_ordered_ids[i] is null then
      raise exception 'invalid_order';
    end if;
    update public.shared_tracks
      set position = i
      where room_id = p_room_id and id = p_ordered_ids[i];
  end loop;

  update public.room_queue set revision = v_row.revision where room_id = p_room_id;

  return public.queue_snapshot(p_room_id);
end;
$$;