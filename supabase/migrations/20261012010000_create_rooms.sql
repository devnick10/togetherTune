-- TogetherTune: rooms, memberships, and invitations.
-- Every write to these tables goes through SECURITY DEFINER RPCs so that the
-- two-member cap and invitation rules are enforced in the database.

create extension if not exists pgcrypto;

---------------------------------------------------------------------
-- Rooms
---------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'closed')),
  max_members smallint not null default 2 check (max_members between 1 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_name_length check (char_length(name) between 1 and 60)
);

-- Clamp auto-created rooms so the default can never exceed the product cap.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger rooms_set_updated_at
before update on public.rooms
for each row execute function public.set_updated_at();

---------------------------------------------------------------------
-- Memberships
---------------------------------------------------------------------

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id, joined_at)
);

-- At most one active membership per user per room.
create unique index room_members_active_unique
  on public.room_members (room_id, user_id)
  where left_at is null;

-- Table-level guard for the member cap; the RPCs additionally serialize joins
-- with an advisory lock so concurrent redemptions cannot overflow the cap.
create or replace function public.enforce_room_member_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max smallint;
  v_active integer;
begin
  if new.left_at is null then
    select max_members into v_max from public.rooms where id = new.room_id;
    select count(*) into v_active
      from public.room_members
      where room_id = new.room_id and left_at is null;
    if v_active >= v_max then
      raise exception 'Room is full (max % members).', v_max;
    end if;
  end if;
  return new;
end;
$$;

create trigger room_members_limit
before insert on public.room_members
for each row execute function public.enforce_room_member_limit();

---------------------------------------------------------------------
-- Invitations
---------------------------------------------------------------------

create table public.room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  invite_code_hash text not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index room_invites_room_idx on public.room_invites (room_id);
create unique index room_invites_code_hash_idx on public.room_invites (invite_code_hash);

---------------------------------------------------------------------
-- Membership helpers used by RLS policies.
-- SECURITY DEFINER so policy evaluation never recurses back into RLS.
---------------------------------------------------------------------

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = p_room_id and user_id = auth.uid() and left_at is null
  );
$$;

create or replace function public.is_room_owner(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = p_room_id
      and user_id = auth.uid()
      and role = 'owner'
      and left_at is null
  );
$$;

---------------------------------------------------------------------
-- Row Level Security
---------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_invites enable row level security;

-- Rooms: members can view; owners can update. Inserts/deletes only via RPCs.
create policy "Members can view their rooms"
  on public.rooms for select to authenticated
  using (public.is_room_member(id) or created_by = auth.uid());

create policy "Owners can update their rooms"
  on public.rooms for update to authenticated
  using (public.is_room_owner(id))
  with check (public.is_room_owner(id));

-- Members can see the roster of their own rooms (and always their own rows).
create policy "Members can view room rosters"
  on public.room_members for select to authenticated
  using (public.is_room_member(room_id) or user_id = auth.uid());

-- Invitations are hashed and only touched through RPCs; no direct access.

---------------------------------------------------------------------
-- RPC: create a room with the caller as owner.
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

  insert into public.rooms (name, created_by, status, max_members)
  values (trim(p_name), v_uid, 'active', 2)
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'owner');

  return v_room;
end;
$$;

---------------------------------------------------------------------
-- RPC: mint an invitation. Returns the raw code to share; only its
-- SHA-256 hash is stored. Default TTL is 7 days.
---------------------------------------------------------------------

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
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_owner(p_room_id) then
    raise exception 'not_owner';
  end if;

  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.id is null or v_room.status <> 'active' then
    raise exception 'room_not_active';
  end if;

  if v_ttl is null or v_ttl <= 0 then
    v_ttl := 168;
  end if;

  -- 18 random bytes -> 36 hex chars.
  loop
    v_token := encode(gen_random_bytes(18), 'hex');
    v_hash := encode(digest(v_token, 'sha256'), 'hex');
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

---------------------------------------------------------------------
-- RPC: redeem an invitation. Returns the room id on success.
-- Serializes joins per room so concurrent redemptions cannot exceed the cap.
---------------------------------------------------------------------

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

  v_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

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
-- RPC: list the caller's active rooms with their role and member count.
---------------------------------------------------------------------

create or replace function public.list_my_rooms()
returns table (
  id uuid,
  name text,
  status text,
  max_members smallint,
  role text,
  member_count integer,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
    select
      r.id,
      r.name,
      r.status,
      r.max_members,
      rm.role,
      (
        select count(*)::integer
        from public.room_members a
        where a.room_id = r.id and a.left_at is null
      )::integer as member_count,
      r.created_at,
      r.updated_at
    from public.rooms r
    join public.room_members rm on rm.room_id = r.id
    where rm.user_id = auth.uid()
      and rm.left_at is null
      and r.status = 'active'
    order by r.created_at desc;
end;
$$;

---------------------------------------------------------------------
-- RPC: leave a room (and close it when the owner leaves).
---------------------------------------------------------------------

create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  select role into v_role
  from public.room_members
  where room_id = p_room_id and user_id = v_uid and left_at is null;

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  update public.room_members set left_at = now()
  where room_id = p_room_id and user_id = v_uid and left_at is null;

  if v_role = 'owner' then
    update public.rooms set status = 'closed', updated_at = now()
    where id = p_room_id;
    update public.room_members set left_at = now()
    where room_id = p_room_id and left_at is null;
  end if;
end;
$$;