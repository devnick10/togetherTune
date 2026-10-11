-- TogetherTune Milestone 5: authoritative shared playback state.
--
-- A single row per room holds the playback state. The row carries a monotonically
-- increasing revision that every control mutation must match, so stale concurrent
-- updates cannot silently overwrite newer state. All writes go through the
-- UPDATE_ROOM_PLAYBACK RPC (SECURITY DEFINER, member-only); the table is readable
-- via RLS so Realtime Postgres Changes can broadcast rows only to room members.

create table public.room_playback (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  revision bigint not null default 0,
  status text not null default 'idle' check (status in ('idle', 'playing', 'paused')),
  track_id text,
  position_ms integer not null default 0 check (position_ms >= 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on column public.room_playback.position_ms is
  'Playhead in milliseconds. Only moves via seek or track change; play and pause do not shift it.';
comment on column public.room_playback.revision is
  'Monotonically increasing per room. Every update requires the expected revision.';

-- Every successful update bumps the revision and refreshes the author/timestamp,
-- so even a direct UPDATE could not regress or reuse a revision.
create or replace function public.bump_playback_revision()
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

create trigger room_playback_bump_revision
  before update on public.room_playback
  for each row execute function public.bump_playback_revision();

alter table public.room_playback enable row level security;

-- Readable only by active members; writes are exclusively via the RPC.
create policy "Members can view playback state"
  on public.room_playback for select to authenticated
  using (public.is_room_member(room_id));

-- Broadcast changes through Realtime Postgres Changes so all connected members
-- converge on the database as the source of truth. RLS filters each recipient's
-- rows, so non-members receive nothing.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_playback'
     ) then
    execute 'alter publication supabase_realtime add table public.room_playback';
  end if;
end
$$;

---------------------------------------------------------------------
-- RPC: read the room's authoritative playback state.
-- Returns a synthetic idle row (revision 0) when none exists yet.
---------------------------------------------------------------------

create or replace function public.get_room_playback(p_room_id uuid)
returns table (
  room_id uuid,
  revision bigint,
  status text,
  track_id text,
  position_ms integer,
  updated_by uuid,
  updated_at timestamptz,
  server_now timestamptz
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
    select rp.room_id, rp.revision, rp.status, rp.track_id, rp.position_ms,
           rp.updated_by, rp.updated_at, now()
    from public.room_playback rp
    where rp.room_id = p_room_id;

  if not found then
    return query
      select p_room_id, 0::bigint, 'idle'::text, null::text, 0::integer,
             null::uuid, null::timestamptz, now();
  end if;
end;
$$;

---------------------------------------------------------------------
-- RPC: apply a playback transition.
--
-- Invariants (enforced here and mirrored by client-side pure logic):
--   * p_expected_revision must equal the current revision, or the update is
--     rejected with 'revision_conflict' (monotonic, optimistic concurrency).
--   * An empty playback row is revision 0.
--   * A non-null p_track_id changes the track and restarts the playhead.
--   * p_seek replaces the playhead with p_position_ms.
--   * play/pause never move the playhead.
--   * Only active members of an active room may transition.
--
-- Concurrency: a per-room advisory lock serializes the read-then-write so two
-- racing controllers both see a consistent revision; the loser must resync.
---------------------------------------------------------------------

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
  if p_track_id is not null and char_length(p_track_id) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  if p_position_ms is null or p_position_ms < 0 or p_position_ms > 43200000 then
    raise exception 'invalid_position';
  end if;

  -- Serialize concurrent transitions for the room (same advisory key as the
  -- membership RPCs, so intra-room operations stay deadlock-free).
  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select * into v_row from public.room_playback where room_id = p_room_id for update;

  if v_row.room_id is null then
    -- No row yet: the implicit baseline revision is 0.
    if p_expected_revision <> 0 then
      raise exception 'revision_conflict';
    end if;

    insert into public.room_playback (room_id, revision, status, track_id, position_ms, updated_by)
    values (p_room_id, 1, p_status, v_new_track, v_new_position, v_uid)
    returning * into v_row;
    return v_row;
  end if;

  if v_row.revision <> p_expected_revision then
    raise exception 'revision_conflict';
  end if;

  -- A track change always restarts the playhead from p_position_ms.
  if p_track_id is not null then
    v_new_position := p_position_ms;
  else
    v_new_track := v_row.track_id;
    -- Play/pause must never move the playhead; only an explicit seek does.
    if not p_seek then
      v_new_position := v_row.position_ms;
    end if;
  end if;

  update public.room_playback
  set status = p_status, track_id = v_new_track, position_ms = v_new_position
  where room_id = p_room_id
  returning * into v_row;

  return v_row;
end;
$$;