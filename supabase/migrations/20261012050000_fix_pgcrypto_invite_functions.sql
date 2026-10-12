-- Forward-only fix for the Milestone 3 invitation helpers.
--
-- M3 declared `create extension if not exists pgcrypto;` and then called
-- `gen_random_bytes`/`digest` unqualified from SECURITY DEFINER functions that
-- run with `set search_path = ''`. Supabase (and its postgres image) preinstall
-- pgcrypto in the `extensions` schema, so the M3 CREATE EXTENSION is a no-op and
-- the unqualified calls cannot resolve under an empty search path, making
-- create_invite/redeem_invite fail at runtime with `function ... does not exist`.
--
-- This migration re-creates both functions with schema-qualified references.
-- Signatures, return types, behavior, and security settings are unchanged; M3 is
-- left untouched because it has already been applied.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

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
