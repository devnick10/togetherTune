-- TogetherTune Milestone 10: live room membership.
--
-- The room page fetched members once and never refreshed, and `rooms` /
-- `room_members` were not in the Realtime publication, so a second user joining
-- (or the owner closing the room) did not update the other session without a
-- manual reload. This forward-only migration:
--   1. Recognizes a `room:<uuid>` topic in the topic parser, so the existing
--      membership-gated Realtime read policy also authorizes room metadata
--      channels.
--   2. Publishes `rooms` and `room_members` so Postgres Changes can deliver
--      membership/status updates (row visibility is still enforced by RLS).

---------------------------------------------------------------------
-- 1. Authorize the `room:<uuid>` topic for room members.
---------------------------------------------------------------------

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

-- Internal helper: keep it uncallable by API roles.
revoke all on function public.realtime_topic_room_id(text) from public, anon, authenticated;

---------------------------------------------------------------------
-- 2. Publish room membership + status tables.
--
-- Guarded so the plain-Postgres test harness (no `supabase_realtime`
-- publication) stays valid.
---------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
    ) then
      execute 'alter publication supabase_realtime add table public.rooms';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'room_members'
    ) then
      execute 'alter publication supabase_realtime add table public.room_members';
    end if;
  else
    raise notice 'supabase_realtime publication not present; skipping room publication';
  end if;
end
$$;
