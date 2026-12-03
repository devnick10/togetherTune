-- TogetherTune Milestone 10: Realtime policies for partitioned messages table.
--
-- Supabase stores Realtime authorization rows in `realtime.messages`, which is a
-- *partitioned* table (`relkind = 'p'`), not an ordinary table. The Milestone 8
-- migration guarded policy creation on `relkind = 'r'`, so on current Supabase
-- (local CLI and hosted) the guard never matched and no policies were created.
-- With RLS enabled on `realtime.messages` and zero policies, every private
-- channel join was rejected and clients stayed in "Reconnecting".
--
-- This migration recreates the same three policies, accepting both ordinary and
-- partitioned tables, and is safe to apply repeatedly. Policies are created on
-- the partitioned parent; Realtime authorizes through the parent, so they apply
-- to all partitions. Row data is still protected by the owning table's RLS.

do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'realtime'
      and c.relname = 'messages'
      and c.relkind in ('r', 'p')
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
