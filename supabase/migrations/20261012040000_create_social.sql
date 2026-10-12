-- TogetherTune Milestone 7: friendships, notifications, and listening history.
--
-- Friendships are a per-unordered-pair state machine. A functional unique
-- index on the normalized pair (least, greatest) makes duplicate relationships
-- "by reversing the same user pair" impossible, and the same pair key drives the
-- advisory lock (seed 8812, matching rooms/playback/queue) so opposite-direction
-- concurrent requests and racing transitions serialize. Writes go exclusively
-- through SECURITY DEFINER RPCs; participants can only read their own rows.
--
-- Notifications are created only inside those RPCs with fixed, server-built
-- payload shapes and are readable only by their recipient.
--
-- Listening history is derived from authoritative room_playback transitions by
-- AFTER triggers that run inside the same transaction as the playback write.
-- A session is a maximal run of 'playing' with a single track; rows are
-- snapshotted for the members present when the session starts. A partial unique
-- index makes duplicate open sessions impossible.

---------------------------------------------------------------------
-- Friendships
---------------------------------------------------------------------

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self_friend check (requester_id <> addressee_id)
);

comment on column public.friendships.status is
  'pending -> accepted (addressee) | rejected (addressee) | cancelled (requester withdraws). rejected is terminal; a cancelled request may be re-activated only by its original requester.';

create trigger friendships_set_updated_at
  before update on public.friendships
  for each row execute function public.set_updated_at();

-- One relationship per unordered pair: spacing out (requester, addressee) pairs
-- that differ only by direction collide with this functional unique index.
create unique index friendships_pair_unique
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create index friendships_requester_status_idx on public.friendships (requester_id, status);
create index friendships_addressee_status_idx on public.friendships (addressee_id, status);

alter table public.friendships enable row level security;

-- Both participants may see their mutual relationship; everyone else sees nothing.
create policy "Friendships are visible to their participants"
  on public.friendships for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

-- Canonical key for an unordered pair; drives the advisory lock that serializes
-- all transitions for the same pair (in either direction). Internal helper.
create or replace function public.friendship_pair_key(p_a uuid, p_b uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select least(p_a::text, p_b::text) || ':' || greatest(p_a::text, p_b::text);
$$;

revoke all on function public.friendship_pair_key(uuid, uuid) from public;

---------------------------------------------------------------------
-- Notifications
---------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('friend_request', 'friend_accepted', 'friend_rejected')),
  actor_id uuid references public.profiles (id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.notifications is
  'Per-user notifications. Payloads have fixed shapes and are built server-side by the social RPCs, never taken from caller input.';

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;

-- Notifications are strictly private to their recipient; writes happen only
-- inside the SECURITY DEFINER social RPCs.
create policy "Notifications are private to their recipient"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

-- Broadcast new rows through Realtime so recipients render promptly; RLS filters
-- each subscriber to their own rows only.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    execute 'alter publication supabase_realtime add table public.notifications';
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
         and tablename = 'friendships'
     ) then
    execute 'alter publication supabase_realtime add table public.friendships';
  end if;
end
$$;

-- Internal helper: create a notification inside the current transaction. Only the
-- social RPCs call it, so a notification is committed or rolled back atomically
-- with the friendship transition that produced it. Direct invocation is revoked.
create or replace function public.notify_user(
  p_user_id uuid,
  p_type text,
  p_actor_id uuid,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_actor_id is null or p_type is null then
    raise exception 'invalid_notification';
  end if;
  if p_type not in ('friend_request', 'friend_accepted', 'friend_rejected') then
    raise exception 'invalid_notification_type';
  end if;

  insert into public.notifications (user_id, type, actor_id, payload)
  values (p_user_id, p_type, p_actor_id, coalesce(p_payload, '{}'::jsonb));
end;
$$;

revoke all on function public.notify_user(uuid, text, uuid, jsonb) from public;

---------------------------------------------------------------------
-- Friendship RPCs
---------------------------------------------------------------------

-- Request friendship. Rejects self-requests, unknown targets, and any existing
-- relationship for the unordered pair; a 'cancelled' row may be re-activated
-- only by its original requester.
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

-- Accept or reject a pending request. Addressee-only and pending-only; the pair
-- lock prevents double-responses and response/cancel races from both succeeding.
create or replace function public.respond_to_friend_request(p_friendship_id uuid, p_accept boolean)
returns public.friendships
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.friendships;
  v_actor public.profiles;
  v_new_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_friendship_id is null then
    raise exception 'invalid_friendship';
  end if;

  select * into v_row from public.friendships where id = p_friendship_id;
  if v_row.id is null then
    raise exception 'invalid_friendship';
  end if;
  if v_row.addressee_id <> v_uid then
    raise exception 'not_a_participant';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(public.friendship_pair_key(v_row.requester_id, v_row.addressee_id), 8812)
  );

  select * into v_row from public.friendships where id = p_friendship_id;
  if v_row.id is null then
    raise exception 'invalid_friendship';
  end if;
  if v_row.addressee_id <> v_uid then
    raise exception 'not_a_participant';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'invalid_state';
  end if;

  v_new_status := case when p_accept then 'accepted' else 'rejected' end;

  update public.friendships set status = v_new_status
  where id = p_friendship_id
  returning * into v_row;

  select id, username, display_name into v_actor
  from public.profiles where id = v_uid;

  perform public.notify_user(
    v_row.requester_id,
    case when p_accept then 'friend_accepted' else 'friend_rejected' end,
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

-- Withdraw a pending request. Original-requester-only and pending-only.
create or replace function public.cancel_friend_request(p_friendship_id uuid)
returns public.friendships
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.friendships;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_friendship_id is null then
    raise exception 'invalid_friendship';
  end if;

  select * into v_row from public.friendships where id = p_friendship_id;
  if v_row.id is null then
    raise exception 'invalid_friendship';
  end if;
  if v_row.requester_id <> v_uid then
    raise exception 'not_a_participant';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(public.friendship_pair_key(v_row.requester_id, v_row.addressee_id), 8812)
  );

  select * into v_row from public.friendships where id = p_friendship_id;
  if v_row.id is null then
    raise exception 'invalid_friendship';
  end if;
  if v_row.requester_id <> v_uid then
    raise exception 'not_a_participant';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'invalid_state';
  end if;

  update public.friendships set status = 'cancelled'
  where id = p_friendship_id
  returning * into v_row;

  return v_row;
end;
$$;

-- List the caller's friendships with the other participant's profile and the
-- direction (incoming == true when the other person requested the caller).
create or replace function public.list_friendships()
returns table (
  id uuid,
  status text,
  requester_id uuid,
  addressee_id uuid,
  other_user_id uuid,
  other_username text,
  other_display_name text,
  incoming boolean,
  created_at timestamptz,
  updated_at timestamptz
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

  return query
    select
      f.id,
      f.status,
      f.requester_id,
      f.addressee_id,
      case when f.requester_id = v_uid then f.addressee_id else f.requester_id end,
      p.username,
      p.display_name,
      (f.addressee_id = v_uid),
      f.created_at,
      f.updated_at
    from public.friendships f
    join public.profiles p
      on p.id = case when f.requester_id = v_uid then f.addressee_id else f.requester_id end
    where f.requester_id = v_uid or f.addressee_id = v_uid
    order by f.updated_at desc;
end;
$$;

---------------------------------------------------------------------
-- Notification RPCs (recipient-only by construction)
---------------------------------------------------------------------

create or replace function public.list_notifications(p_limit integer default 50)
returns table (
  id uuid,
  type text,
  actor_id uuid,
  actor_username text,
  actor_display_name text,
  payload jsonb,
  read_at timestamptz,
  created_at timestamptz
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
    v_limit := 50;
  end if;

  return query
    select n.id, n.type, n.actor_id, p.username, p.display_name, n.payload, n.read_at, n.created_at
    from public.notifications n
    left join public.profiles p on p.id = n.actor_id
    where n.user_id = v_uid
    order by n.created_at desc
    limit v_limit;
end;
$$;

-- Mark specific notifications read. Only the recipient's own rows are touched;
-- ids belonging to other users (or ids that do not exist) are safe no-ops.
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

  update public.notifications
  set read_at = now()
  where user_id = v_uid
    and (p_ids is null or id = any(p_ids));
end;
$$;

create or replace function public.mark_all_notifications_read()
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

  update public.notifications
  set read_at = now()
  where user_id = v_uid and read_at is null;
end;
$$;

---------------------------------------------------------------------
-- Listening history
---------------------------------------------------------------------

create table public.listening_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  track_id text not null references public.tracks (catalog_key) on delete restrict,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint listening_history_ended_after_start
    check (ended_at is null or ended_at >= started_at)
);

comment on table public.listening_history is
  'One row per (member, playing session). A session is a maximal run of "playing" with a single track; rows are snapshotted for the members present when the session starts, so a member joining mid-session gets no entry for the already-running session.';

create index listening_history_user_started_idx
  on public.listening_history (user_id, started_at desc);

-- Fast lookup when closing sessions for a room.
create index listening_history_room_open_idx
  on public.listening_history (room_id, user_id) where ended_at is null;

-- A user cannot hold two open sessions for the same track in the same room.
create unique index listening_history_open_unique
  on public.listening_history (room_id, track_id, user_id) where ended_at is null;

alter table public.listening_history enable row level security;

-- History is private to the user it describes; rows are written only by the
-- triggers below (owner-run), never directly.
create policy "Listening history is visible to its owner"
  on public.listening_history for select to authenticated
  using (user_id = auth.uid());

-- Derive sessions from authoritative playback transitions. Runs AFTER the
-- transition inside the same (already advisory-locked) transaction as
-- update_room_playback, so concurrent writers cannot double-open a session.
create or replace function public.sync_listening_history()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_old_active boolean;
  v_new_active boolean;
begin
  v_room_id := coalesce(new.room_id, old.room_id);
  v_old_active := (tg_op <> 'insert')
    and old.status = 'playing' and old.track_id is not null;
  v_new_active := (tg_op <> 'delete')
    and new.status = 'playing' and new.track_id is not null;

  if v_new_active and (not v_old_active or old.track_id is distinct from new.track_id) then
    -- Session opens (or track changes while playing): close anything still open
    -- for the room (self-healing), then snapshot the members present now. The
    -- partial unique index is the backstop against a duplicated open session.
    update public.listening_history
    set ended_at = now()
    where room_id = v_room_id and ended_at is null;

    insert into public.listening_history (user_id, room_id, track_id, started_at)
    select rm.user_id, v_room_id, new.track_id, now()
    from public.room_members rm
    where rm.room_id = v_room_id
      and rm.left_at is null
    on conflict (room_id, track_id, user_id) where ended_at is null do nothing;
  elsif v_old_active and not v_new_active then
    -- Session closes (pause/idle/delete): close the open rows.
    update public.listening_history
    set ended_at = now()
    where room_id = v_room_id and ended_at is null;
  end if;

  return null;
end;
$$;

create trigger room_playback_sync_listening_history
  after insert or update or delete on public.room_playback
  for each row execute function public.sync_listening_history();

-- Closing a room must not leave dangling open sessions.
create or replace function public.close_listening_history_on_room_close()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'closed' and (old.status is distinct from 'closed') then
    update public.listening_history
    set ended_at = now()
    where room_id = new.id and ended_at is null;
  end if;
  return null;
end;
$$;

create trigger rooms_close_listening_history
  after update of status on public.rooms
  for each row execute function public.close_listening_history_on_room_close();

---------------------------------------------------------------------
-- Recent sessions (Home page)
---------------------------------------------------------------------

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
    join public.tracks t on t.catalog_key = h.track_id
    where h.user_id = v_uid
    order by h.started_at desc
    limit v_limit;
end;
$$;