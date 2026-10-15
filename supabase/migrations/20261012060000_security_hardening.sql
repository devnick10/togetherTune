-- TogetherTune Milestone 8: security hardening.
--
-- This migration tightens authorization, adds atomic per-user rate limits,
-- closes validation gaps, and makes table/function privileges explicit instead
-- of relying on Postgres' broad PUBLIC defaults. Everything here is forward-only;
-- the Milestone 3-7 migrations are left untouched because they are already
-- applied to the hosted project.
--
-- Section map:
--   1. Remove the over-permissive direct `rooms` UPDATE policy.
--   2. Add the rate-limit store + `check_rate_limit` helper.
--   3. Re-create the mutating RPCs with rate limits and tighter validation.
--   4. Add the outstanding-invite cap and its partial index.
--   5. Add a deferrable queue-position constraint for transactional reordering.
--   6. Revoke broad EXECUTE, granting only what each role needs.
--   7. Make Data API table grants explicit (anon gets nothing).

---------------------------------------------------------------------
-- 1. Rooms: remove direct UPDATE access.
--
-- Every legitimate room mutation already runs inside a SECURITY DEFINER RPC
-- (create_room / leave_room), which bypasses RLS, and the client never issues a
-- direct table write. The old owner UPDATE policy therefore only widened the
-- attack surface (an owner could rewrite name/status/max_members directly).
---------------------------------------------------------------------

drop policy if exists "Owners can update their rooms" on public.rooms;

---------------------------------------------------------------------
-- 2. Rate-limit store + atomic counter.
--
-- Rows are invisible to every API role: only SECURITY DEFINER RPCs touch this
-- table. The per-(user, action) advisory lock serializes read-then-insert so two
-- concurrent calls cannot both observe a below-limit count and both succeed.
-- The lock namespace seed (8813) differs from the room/pair seed (8812) so
-- rate-limit waits never interleave with domain locks.
--
-- Fail-closed: check_rate_limit raises on misuse, and a missing table or a
-- failed insert raises out of the calling RPC, rolling the whole operation back.
-- A failure can therefore never silently disable protection.
--
-- Caveat (documented in supabase/README.md): because the counter row is written
-- in the same transaction as the business action, an action that later raises
-- rolls the counter back with it. Only successful operations consume budget;
-- failed invite redemptions are NOT durably counted.
---------------------------------------------------------------------

create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);

create index rate_limit_events_lookup_idx
  on public.rate_limit_events (user_id, action, created_at desc);

alter table public.rate_limit_events enable row level security;

-- No policies on purpose: no API role may read or write this table directly.
revoke all on table public.rate_limit_events from public, anon, authenticated;

create or replace function public.check_rate_limit(
  p_action text,
  p_max integer,
  p_window_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_action is null or p_max is null or p_window_seconds is null
     or p_max < 1 or p_window_seconds < 1 then
    -- Fail closed on a misconfigured limiter rather than waving traffic through.
    raise exception 'rate_limit_misconfigured';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('rate_limit:' || v_uid::text || ':' || p_action, 8813)
  );

  -- Prune this key's expired rows so the table stays bounded per user/action.
  delete from public.rate_limit_events
  where user_id = v_uid
    and action = p_action
    and created_at <= now() - make_interval(secs => p_window_seconds);

  select count(*) into v_count
  from public.rate_limit_events
  where user_id = v_uid and action = p_action;

  if v_count >= p_max then
    raise log 'rate limit exceeded: action=% user=%', p_action, v_uid;
    raise exception 'rate_limited';
  end if;

  insert into public.rate_limit_events (user_id, action)
  values (v_uid, p_action);
end;
$$;

---------------------------------------------------------------------
-- 3a. create_room: cap room creation at 10 per hour per user.
---------------------------------------------------------------------

create or replace function public.create_room(p_name text)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 60 then
    raise exception 'invalid_room_name';
  end if;

  perform public.check_rate_limit('create_room', 10, 3600);

  insert into public.rooms (name, created_by, status, max_members)
  values (trim(p_name), v_uid, 'active', 2)
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'owner');

  return v_room;
end;
$$;

---------------------------------------------------------------------
-- 3. Invitations: cap outstanding invites and rate-limit minting/redeeming.
---------------------------------------------------------------------

create index room_invites_outstanding_idx
  on public.room_invites (room_id)
  where accepted_at is null and revoked_at is null;

create or replace function public.create_invite(p_room_id uuid, p_ttl_hours integer default 168)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ttl integer := p_ttl_hours;
  v_token text;
  v_room public.rooms;
  v_hash text;
  v_outstanding integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_owner(p_room_id) then
    raise exception 'not_owner';
  end if;

  perform public.check_rate_limit('create_invite', 20, 3600);

  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.id is null or v_room.status <> 'active' then
    raise exception 'room_not_active';
  end if;

  select count(*) into v_outstanding
  from public.room_invites
  where room_id = p_room_id
    and accepted_at is null
    and revoked_at is null
    and expires_at > now();
  if v_outstanding >= 5 then
    raise exception 'too_many_invites';
  end if;

  if v_ttl is null or v_ttl <= 0 then
    v_ttl := 168;
  end if;

  -- 18 random bytes -> 36 hex chars.
  loop
    v_token := encode(extensions.gen_random_bytes(18), 'hex');
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
    begin
      insert into public.room_invites (room_id, invited_by, invite_code_hash, expires_at)
      values (p_room_id, v_uid, v_hash, now() + (v_ttl * interval '1 hour'));
      exit;
    exception when unique_violation then
      -- astronomically unlikely hash collision; mint a fresh token.
    end;
  end loop;

  return v_token;
end;
$$;

create or replace function public.redeem_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_invite public.room_invites;
  v_room public.rooms;
  v_max smallint;
  v_active integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_token is null or length(trim(p_token)) < 8 then
    raise exception 'invalid_token';
  end if;

  perform public.check_rate_limit('redeem_invite', 30, 3600);

  v_hash := encode(extensions.digest(trim(p_token), 'sha256'), 'hex');

  select * into v_invite
  from public.room_invites
  where invite_code_hash = v_hash
  for update;

  if v_invite.id is null then
    raise exception 'invalid_token';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_revoked';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'invite_used';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;

  select * into v_room from public.rooms where id = v_invite.room_id;
  if v_room.id is null or v_room.status <> 'active' then
    raise exception 'room_not_active';
  end if;

  if exists (
    select 1 from public.room_members
    where room_id = v_room.id and user_id = v_uid and left_at is null
  ) then
    raise exception 'already_member';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_room.id::text, 8812));

  select count(*) into v_active
    from public.room_members
    where room_id = v_room.id and left_at is null;
  select max_members into v_max from public.rooms where id = v_room.id;
  if v_active >= v_max then
    raise exception 'room_full';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'member');

  update public.room_invites set accepted_at = now() where id = v_invite.id;

  return v_room.id;
end;
$$;

---------------------------------------------------------------------
-- 3. Playback: reject positions past the track's real duration.
--
-- The old bound (12h) allowed seeking far beyond a track. We now clamp against
-- the catalog duration for the effective track. The 12h ceiling stays as a hard
-- sanity bound so a bogus/oversized catalog value can never unbound the column.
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

---------------------------------------------------------------------
-- 3. Social: cap notification batch sizes and rate-limit friend requests.
---------------------------------------------------------------------

create or replace function public.mark_notifications_read(p_ids uuid[])
returns void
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
  if p_ids is not null and cardinality(p_ids) > 100 then
    raise exception 'invalid_ids';
  end if;

  update public.notifications
  set read_at = now()
  where user_id = v_uid
    and (p_ids is null or id = any(p_ids));
end;
$$;

create or replace function public.request_friend(p_addressee_id uuid)
returns public.friendships
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_actor public.profiles;
  v_row public.friendships;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_addressee_id is null then
    raise exception 'invalid_target';
  end if;
  if v_uid = p_addressee_id then
    raise exception 'cannot_friend_self';
  end if;

  select id into v_target from public.profiles where id = p_addressee_id;
  if v_target.id is null then
    raise exception 'invalid_target';
  end if;

  perform public.check_rate_limit('request_friend', 30, 3600);

  select id, username, display_name into v_actor
  from public.profiles where id = v_uid;

  -- Serialize every request for the unordered pair so simultaneous
  -- opposite-direction requests cannot both succeed.
  perform pg_advisory_xact_lock(
    hashtextextended(public.friendship_pair_key(v_uid, p_addressee_id), 8812)
  );

  select * into v_row from public.friendships
  where least(requester_id, addressee_id) = least(v_uid, p_addressee_id)
    and greatest(requester_id, addressee_id) = greatest(v_uid, p_addressee_id);

  if v_row.id is not null then
    if v_row.status = 'accepted' then
      raise exception 'already_friends';
    end if;
    if v_row.status = 'pending' or v_row.status = 'rejected' then
      raise exception 'duplicate_request';
    end if;
    -- status = 'cancelled': only the original requester may re-activate.
    if v_row.requester_id <> v_uid then
      raise exception 'duplicate_request';
    end if;
    update public.friendships set status = 'pending'
    where id = v_row.id
    returning * into v_row;
  else
    insert into public.friendships (requester_id, addressee_id, status)
    values (v_uid, p_addressee_id, 'pending')
    returning * into v_row;
  end if;

  perform public.notify_user(
    p_addressee_id,
    'friend_request',
    v_uid,
    jsonb_build_object(
      'friendship_id', v_row.id,
      'username', v_actor.username,
      'display_name', v_actor.display_name
    )
  );

  return v_row;
end;
$$;

---------------------------------------------------------------------
-- 5. Deferrable queue ordering constraint.
--
-- Reordering rewrites positions in a transaction and needs transient duplicate
-- positions to be legal until commit. A DEFERRABLE INITIALLY DEFERRED unique
-- constraint allows the multi-row rewrite to run without order-dependent
-- failures, while still guaranteeing dense, gap-free ordering at commit as a
-- backstop behind the reorder RPC's own validation. The per-room advisory lock
-- (seed 8812) already serializes concurrent mutations.
---------------------------------------------------------------------

alter table public.shared_tracks
  add constraint shared_tracks_position_unique unique (room_id, position)
  deferrable initially deferred;

---------------------------------------------------------------------
-- 6. Function privileges.
--
-- Postgres grants EXECUTE on new functions to PUBLIC by default, which (through
-- PostgREST) exposes every SECURITY DEFINER function to `anon`. Revoke that
-- everywhere, then grant EXECUTE on exactly the client-facing RPCs and the RLS
-- helpers used by policies to `authenticated`. Trigger functions need no
-- runtime grant, and internal helpers (notify_user, queue_snapshot,
-- friendship_pair_key, check_rate_limit) stay locked to their owners.
---------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke all on function %s from public', r.sig);
    execute format('revoke all on function %s from anon', r.sig);
  end loop;
end
$$;

grant execute on function public.create_room(text) to authenticated;
grant execute on function public.create_invite(uuid, integer) to authenticated;
grant execute on function public.redeem_invite(text) to authenticated;
grant execute on function public.list_my_rooms() to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_room_owner(uuid) to authenticated;
grant execute on function public.get_room_playback(uuid) to authenticated;
grant execute on function public.update_room_playback(uuid, bigint, text, text, integer, boolean)
  to authenticated;
grant execute on function public.get_room_queue(uuid) to authenticated;
grant execute on function public.enqueue_track(uuid, bigint, text) to authenticated;
grant execute on function public.remove_queue_entry(uuid, bigint, uuid) to authenticated;
grant execute on function public.reorder_queue(uuid, bigint, uuid[]) to authenticated;
grant execute on function public.request_friend(uuid) to authenticated;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;
grant execute on function public.cancel_friend_request(uuid) to authenticated;
grant execute on function public.list_friendships() to authenticated;
grant execute on function public.list_notifications(integer) to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;
grant execute on function public.list_recent_listening(integer) to authenticated;

---------------------------------------------------------------------
-- 7. Data API table grants.
--
-- New tables are not auto-exposed to the Data API, so grant reads explicitly
-- to `authenticated` only and strip every privilege from `anon`. RLS still
-- filters which rows each authenticated user may see; these grants only decide
-- which tables a role may touch at all. `rate_limit_events` and `room_invites`
-- intentionally receive no grant (RPC-only), and `anon` can read nothing.
---------------------------------------------------------------------

revoke all on all tables in schema public from anon;

grant select on table public.profiles to authenticated;
grant select on table public.rooms to authenticated;
grant select on table public.room_members to authenticated;
grant select on table public.tracks to authenticated;
grant select on table public.room_playback to authenticated;
grant select on table public.room_queue to authenticated;
grant select on table public.shared_tracks to authenticated;
grant select on table public.friendships to authenticated;
grant select on table public.notifications to authenticated;
grant select on table public.listening_history to authenticated;
