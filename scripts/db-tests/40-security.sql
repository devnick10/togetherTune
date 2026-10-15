-- Milestone 8: security-hardening assertions.
-- Run via scripts/db-tests/run.sh, after 30-social.sql.
--
-- These blocks run as the superuser (they exercise RPC behavior, not RLS).
-- Role/privilege checks live in run.sh under `set role anon|authenticated`,
-- matching the earlier milestone split.

\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000007', 'grace@test'),
  ('00000000-0000-0000-0000-000000000008', 'heidi@test')
on conflict (id) do nothing;

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-000000000001';
  v_g uuid := '00000000-0000-0000-0000-000000000007';
  v_h uuid := '00000000-0000-0000-0000-000000000008';
  v_room uuid;
  v_room2 uuid;
  v_room3 uuid;
  v_id1 uuid;
  v_id2 uuid;
  v_id3 uuid;
  v_tracks text[];
  v_positions integer[];
  v_count integer;
  i integer;
begin
  -------------------------------------------------------------------
  -- Rate limiting
  -------------------------------------------------------------------

  -- sec1: a misconfigured limiter fails closed rather than allowing traffic.
  perform set_config('request.jwt.claim.sub', v_g::text, true);
  begin
    perform public.check_rate_limit('x', 0, 60);
    raise exception 'TEST FAIL sec1: misconfigured limiter accepted';
  exception when others then
    if sqlerrm not like '%rate_limit_misconfigured%' then raise; end if;
  end;

  -- sec2: create_room allows 10 per hour, then rejects.
  for i in 1 .. 10 loop
    perform public.create_room('Rate Room ' || i);
  end loop;
  begin
    perform public.create_room('Rate Room 11');
    raise exception 'TEST FAIL sec2: create_room rate limit not enforced';
  exception when others then
    if sqlerrm not like '%rate_limited%' then raise; end if;
  end;

  -- sec2b: the budget is per user, not global.
  perform set_config('request.jwt.claim.sub', v_h::text, true);
  perform public.create_room('Fresh User Room');

  -------------------------------------------------------------------
  -- Outstanding invite cap
  -------------------------------------------------------------------

  select id into v_room from public.rooms
    where created_by = v_g and name = 'Rate Room 1';

  perform set_config('request.jwt.claim.sub', v_g::text, true);
  for i in 1 .. 5 loop
    perform public.create_invite(v_room);
  end loop;
  begin
    perform public.create_invite(v_room);
    raise exception 'TEST FAIL sec3: outstanding invite cap not enforced';
  exception when others then
    if sqlerrm not like '%too_many_invites%' then raise; end if;
  end;

  -------------------------------------------------------------------
  -- Notification batch cap
  -------------------------------------------------------------------

  perform public.notify_user(v_g, 'friend_request', v_a, '{}'::jsonb);
  perform set_config('request.jwt.claim.sub', v_g::text, true);
  begin
    perform public.mark_notifications_read(
      (select array_agg(gen_random_uuid()) from generate_series(1, 101))
    );
    raise exception 'TEST FAIL sec4: oversized notification batch accepted';
  exception when others then
    if sqlerrm not like '%invalid_ids%' then raise; end if;
  end;
  -- A full-size batch of no-op ids is still allowed.
  perform public.mark_notifications_read(
    (select array_agg(gen_random_uuid()) from generate_series(1, 100))
  );

  -------------------------------------------------------------------
  -- Playback position vs. track duration
  -------------------------------------------------------------------

  perform set_config('request.jwt.claim.sub', v_h::text, true);
  select id into v_room2 from public.create_room('Duration Room');

  begin
    perform public.update_room_playback(v_room2, 0, 'playing', 'sample-tone-440', 300000, false);
    raise exception 'TEST FAIL sec5a: position past track duration accepted';
  exception when others then
    if sqlerrm not like '%invalid_position%' then raise; end if;
  end;
  -- Exactly at the duration is valid (the client seeks there on natural end).
  perform public.update_room_playback(v_room2, 0, 'playing', 'sample-tone-440', 120000, false);

  -------------------------------------------------------------------
  -- Queue ordering: deferrable constraint + transactional reorder
  -------------------------------------------------------------------

  select id into v_room3 from public.create_room('Reorder Room');
  perform public.enqueue_track(v_room3, 0, 'sample-tone-440');
  perform public.enqueue_track(v_room3, 1, 'sample-tone-220');
  perform public.enqueue_track(v_room3, 2, 'sample-tone-660');

  select id into v_id1 from public.shared_tracks where room_id = v_room3 and position = 1;
  select id into v_id2 from public.shared_tracks where room_id = v_room3 and position = 2;
  select id into v_id3 from public.shared_tracks where room_id = v_room3 and position = 3;

  -- sec6a: reversing the queue forces transient position collisions that only a
  -- deferred constraint permits within the transaction.
  perform public.reorder_queue(v_room3, 3, array[v_id3, v_id2, v_id1]);
  select array_agg(track_id order by position), array_agg(position order by position)
    into v_tracks, v_positions
    from public.shared_tracks where room_id = v_room3;
  if v_tracks <> array['sample-tone-660', 'sample-tone-220', 'sample-tone-440']
     or v_positions <> array[1, 2, 3] then
    raise exception 'TEST FAIL sec6a: reversed order %, positions %', v_tracks, v_positions;
  end if;

  -- sec6b: removing the middle entry renumbers densely.
  perform public.remove_queue_entry(v_room3, 4, v_id2);
  select array_agg(track_id order by position), array_agg(position order by position)
    into v_tracks, v_positions
    from public.shared_tracks where room_id = v_room3;
  if v_tracks <> array['sample-tone-660', 'sample-tone-440'] or v_positions <> array[1, 2] then
    raise exception 'TEST FAIL sec6b: order after removal %, positions %', v_tracks, v_positions;
  end if;

  -- sec7: the constraint really is deferrable-initial-deferred.
  if not exists (
    select 1 from pg_constraint
    where conname = 'shared_tracks_position_unique'
      and condeferrable
      and condeferred
  ) then
    raise exception 'TEST FAIL sec7: shared_tracks position constraint is not deferred';
  end if;

  -- sec8: a reorder with a stale revision is rejected (optimistic concurrency).
  begin
    perform public.reorder_queue(v_room3, 1, array[v_id1, v_id3]);
    raise exception 'TEST FAIL sec8: stale reorder accepted';
  exception when others then
    if sqlerrm not like '%queue_revision_conflict%' then raise; end if;
  end;
end;
$$;

commit;
