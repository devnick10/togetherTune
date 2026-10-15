-- TogetherTune Milestone 8: Realtime channel authorization.
--
-- Under Supabase's private-channel mode every channel join is authorized
-- against Row Level Security on `realtime.messages`. This migration installs
-- topic parsers + membership helpers and three policies so that every channel
-- type TogetherTune uses is covered:
--
--   * presence:room:<uuid>  -> room members only (read + presence track)
--   * playback:<uuid>       -> room members only (read; Postgres Changes)
--   * queue:<uuid>          -> room members only (read; Postgres Changes)
--   * social:user:<uuid>    -> that user only (read; Postgres Changes)
--
-- The read policies are gated by topic shape plus membership, deliberately NOT
-- by `realtime.messages.extension`. A postgres_changes-only channel still has to
-- pass authorization under private mode, and the topic helper already returns
-- false for every topic TogetherTune does not issue, so this cannot widen access
-- — it only guarantees the room/queue/playback channels we actually use can be
-- joined. Row data remains protected by the owning table's RLS.
--
-- IMPORTANT — hosted dependencies (cannot be set from SQL):
--   1. Dashboard -> Realtime -> "Allow public access to channels" must be
--      Disabled, otherwise private channels are not enforced.
--   2. RLS must be enabled on `realtime.messages`. The schema is locked against
--      DDL (since the 2026-07-14 changelog), so this migration can create
--      policies but cannot `alter table ... enable row level security`. Enabling
--      it is a project-owner action in the Supabase dashboard/Realtime settings.
-- Passing local tests does not prove hosted Realtime is secured; see
-- supabase/README.md for the manual verification checklist.

---------------------------------------------------------------------
-- Topic parsing + authorization helpers.
---------------------------------------------------------------------

-- Extract the room id from a TogetherTune room topic, or null when the topic is
-- not a room topic / does not carry a well-formed UUID. Pure and immutable so it
-- can be inlined into policies safely.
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
  else
    return null;
  end if;

  if v_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_id::uuid;
  end if;
  return null;
end;
$$;

-- Membership check for a room topic. Delegates to is_room_member so the rules
-- stay identical to table RLS. SECURITY DEFINER so policy evaluation does not
-- recurse back through RLS.
create or replace function public.is_room_topic_member(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_room_member(public.realtime_topic_room_id(p_topic));
$$;

-- True only for the caller's own `social:user:<uid>` topic. Identity comes from
-- the verified JWT (auth.uid()), never from the topic string alone.
create or replace function public.is_own_social_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and p_topic = 'social:user:' || (select auth.uid())::text;
$$;

revoke all on function public.realtime_topic_room_id(text) from public, anon, authenticated;
revoke all on function public.is_room_topic_member(text) from public, anon;
revoke all on function public.is_own_social_topic(text) from public, anon;
grant execute on function public.is_room_topic_member(text) to authenticated;
grant execute on function public.is_own_social_topic(text) to authenticated;

---------------------------------------------------------------------
-- Realtime authorization policies.
--
-- Guarded because the local plain-Postgres harness has no `realtime` schema; on
-- Supabase the policies are created on the locked `realtime.messages` table.
-- Only policies may be created there (DDL on the schema is denied), and creating
-- a policy is additive, so this is safe to run against an existing project.
---------------------------------------------------------------------

do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'realtime' and c.relname = 'messages' and c.relkind = 'r'
  ) then
    if not exists (
      select 1 from pg_policies
      where schemaname = 'realtime' and tablename = 'messages'
        and policyname = 'tt_room_topics_read'
    ) then
      execute $policy$
        create policy tt_room_topics_read on realtime.messages
        for select to authenticated
        using (public.is_room_topic_member(realtime.topic()))
      $policy$;
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'realtime' and tablename = 'messages'
        and policyname = 'tt_room_topics_presence_write'
    ) then
      execute $policy$
        create policy tt_room_topics_presence_write on realtime.messages
        for insert to authenticated
        with check (
          realtime.messages.extension = 'presence'
          and public.is_room_topic_member(realtime.topic())
        )
      $policy$;
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'realtime' and tablename = 'messages'
        and policyname = 'tt_own_social_topics_read'
    ) then
      execute $policy$
        create policy tt_own_social_topics_read on realtime.messages
        for select to authenticated
        using (public.is_own_social_topic(realtime.topic()))
      $policy$;
    end if;
  else
    raise notice 'realtime.messages not present; skipping Realtime authorization policies';
  end if;
end
$$;
