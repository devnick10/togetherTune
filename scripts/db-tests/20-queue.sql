-- Milestone 6: shared queue authorization, deterministic ordering, optimistic
-- concurrency, reordering, empty queues, and removal-during-playback.
-- Run via scripts/db-tests/run.sh after 10-playback.sql.

\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'alice@test'),
  ('00000000-0000-0000-0000-000000000002', 'bob@test'),
  ('00000000-0000-0000-0000-000000000003', 'carol@test')
on conflict (id) do nothing;

insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-000000000001', 'alice_t', 'Alice'),
  ('00000000-0000-0000-0000-000000000002', 'bob_t', 'Bob'),
  ('00000000-0000-0000-0000-000000000003', 'carol_t', 'Carol')
on conflict (id) do nothing;

do $$
declare
  v_uid_a uuid := '00000000-0000-0000-0000-000000000001';
  v_uid_b uuid := '00000000-0000-0000-0000-000000000002';
  v_uid_c uuid := '00000000-0000-0000-0000-000000000003';
  v_room uuid;
  v_full_room uuid;
  v_snap jsonb;
  v_tracks text[];
  v_names text[];
  v_positions integer[];
  v_one_track text;
  v_one_pos integer;
  v_one_added uuid;
  v_id_440 uuid;
  v_id_220 uuid;
  v_id_660 uuid;
  v_pb public.room_playback;
  v_pb2 public.room_playback;
  i integer;
begin
  -- q1: anonymous reads are denied.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.get_room_queue('ffffffff-ffff-ffff-ffff-ffffffffffff');
    raise exception 'TEST FAIL q1: anonymous get_room_queue allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  -- q2: a fresh room reads as the empty baseline (revision 0, no entries).
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select id into v_room from public.create_room('M6 Queue Room');
  v_snap := public.get_room_queue(v_room);
  if (v_snap->>'revision')::bigint <> 0 then
    raise exception 'TEST FAIL q2: baseline revision %, want 0', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'entries') <> 0 then
    raise exception 'TEST FAIL q2: baseline queue not empty';
  end if;
  if v_snap->>'updated_by_name' is not null or v_snap->>'updated_at' is not null then
    raise exception 'TEST FAIL q2: baseline editor fields should be null';
  end if;

  -- q3: a non-member can neither read nor mutate the queue.
  perform set_config('request.jwt.claim.sub', v_uid_c::text, true);
  begin
    perform public.get_room_queue(v_room);
    raise exception 'TEST FAIL q3a: non-member read allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;
  begin
    perform public.enqueue_track(v_room, 0, 'sample-tone-440');
    raise exception 'TEST FAIL q3b: non-member enqueue allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  -- q4: first enqueue appends at position 1 and bumps to revision 1.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  v_snap := public.enqueue_track(v_room, 0, 'sample-tone-440');
  if (v_snap->>'revision')::bigint <> 1 then
    raise exception 'TEST FAIL q4: revision %, want 1', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'entries') <> 1 then
    raise exception 'TEST FAIL q4: expected one entry';
  end if;
  select e->>'track_id', (e->>'position')::integer, e->>'added_by'
    into v_one_track, v_one_pos, v_one_added
    from jsonb_array_elements(v_snap->'entries') as t(e)
    limit 1;
  if v_one_track <> 'sample-tone-440' or v_one_pos <> 1 or v_one_added <> v_uid_a then
    raise exception 'TEST FAIL q4: got track %, pos %, added_by %', v_one_track, v_one_pos, v_one_added;
  end if;

  -- q5: a second enqueue keeps deterministic order [440, 220] at positions [1, 2].
  v_snap := public.enqueue_track(v_room, 1, 'sample-tone-220');
  if (v_snap->>'revision')::bigint <> 2 then
    raise exception 'TEST FAIL q5: revision %, want 2', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord), array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-440', 'sample-tone-220'] then
    raise exception 'TEST FAIL q5: order %, want [440 220]', v_tracks;
  end if;
  if v_positions <> array[1, 2] then
    raise exception 'TEST FAIL q5: positions %, want [1 2]', v_positions;
  end if;

  -- q6: bob joins and can add; his entry is stamped as added_by bob.
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_uid_b, 'member');
  perform set_config('request.jwt.claim.sub', v_uid_b::text, true);
  v_snap := public.enqueue_track(v_room, 2, 'sample-tone-660');
  if (v_snap->>'revision')::bigint <> 3 then
    raise exception 'TEST FAIL q6: revision %, want 3', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord), array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-440', 'sample-tone-220', 'sample-tone-660'] then
    raise exception 'TEST FAIL q6: order %, want [440 220 660]', v_tracks;
  end if;

  -- q7: a stale expected revision is rejected for queues too.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  begin
    perform public.enqueue_track(v_room, 2, 'sample-tone-660');
    raise exception 'TEST FAIL q7: stale enqueue accepted';
  exception when others then
    if sqlerrm not like '%queue_revision_conflict%' then raise; end if;
  end;

  -- q8: unknown and null track identifiers are rejected.
  begin
    perform public.enqueue_track(v_room, 3, 'bogus-track');
    raise exception 'TEST FAIL q8a: bogus track accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.enqueue_track(v_room, 3, null);
    raise exception 'TEST FAIL q8b: null track accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;

  -- q9: removing the middle entry renumbers positions densely ([440, 660] -> [1, 2]).
  select id into v_id_220 from public.shared_tracks
    where room_id = v_room and track_id = 'sample-tone-220';
  v_snap := public.remove_queue_entry(v_room, 3, v_id_220);
  if (v_snap->>'revision')::bigint <> 4 then
    raise exception 'TEST FAIL q9: revision %, want 4', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord), array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-440', 'sample-tone-660'] then
    raise exception 'TEST FAIL q9: order %, want [440 660]', v_tracks;
  end if;
  if v_positions <> array[1, 2] then
    raise exception 'TEST FAIL q9: positions %, want dense [1 2]', v_positions;
  end if;

  -- q10: removing an unknown entry is rejected.
  begin
    perform public.remove_queue_entry(v_room, 4, gen_random_uuid());
    raise exception 'TEST FAIL q10: unknown entry removed';
  exception when others then
    if sqlerrm not like '%unknown_entry%' then raise; end if;
  end;

  -- q11: reorder to an exact permutation.
  select id into v_id_440 from public.shared_tracks
    where room_id = v_room and track_id = 'sample-tone-440';
  select id into v_id_660 from public.shared_tracks
    where room_id = v_room and track_id = 'sample-tone-660';
  v_snap := public.reorder_queue(v_room, 4, array[v_id_660, v_id_440]);
  if (v_snap->>'revision')::bigint <> 5 then
    raise exception 'TEST FAIL q11: revision %, want 5', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord), array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-660', 'sample-tone-440'] then
    raise exception 'TEST FAIL q11: order %, want [660 440]', v_tracks;
  end if;
  if v_positions <> array[1, 2] then
    raise exception 'TEST FAIL q11: positions %, want [1 2]', v_positions;
  end if;

  -- q12: reorder rejects duplicates, missing, unknown, and null id lists.
  begin
    perform public.reorder_queue(v_room, 5, array[v_id_660, v_id_660]);
    raise exception 'TEST FAIL q12a: duplicate reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_queue(v_room, 5, array[v_id_660]);
    raise exception 'TEST FAIL q12b: partial reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_queue(v_room, 5, array[v_id_660, gen_random_uuid()]);
    raise exception 'TEST FAIL q12c: unknown id reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_queue(v_room, 5, null);
    raise exception 'TEST FAIL q12d: null reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;

  -- q13: removing the queue entry of the currently-playing track leaves the
  -- authoritative playback row completely unchanged.
  select * into v_pb from public.update_room_playback(v_room, 0, 'playing', 'sample-tone-660', 0, false);
  if v_pb.track_id <> 'sample-tone-660' or v_pb.revision <> 1 then
    raise exception 'TEST FAIL q13a: playback setup %, want 660 rev 1', v_pb;
  end if;
  v_snap := public.remove_queue_entry(v_room, 5, v_id_660);
  if v_snap->>'revision' is null then
    raise exception 'TEST FAIL q13: remove_queue_entry returned no snapshot';
  end if;
  select * into v_pb2 from public.get_room_playback(v_room);
  if v_pb2.revision <> v_pb.revision
     or v_pb2.track_id <> 'sample-tone-660'
     or v_pb2.status <> 'playing'
     or v_pb2.position_ms <> 0 then
    raise exception 'TEST FAIL q13: playback changed during queue removal: %', v_pb2;
  end if;
  select array_agg(e->>'track_id' order by ord), array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-440'] or v_positions <> array[1] then
    raise exception 'TEST FAIL q13: queue after removal %, positions %', v_tracks, v_positions;
  end if;

  -- q14: draining the queue returns a valid, empty snapshot with a bumped revision.
  v_snap := public.remove_queue_entry(v_room, 6, v_id_440);
  if (v_snap->>'revision')::bigint <> 7 then
    raise exception 'TEST FAIL q14: revision %, want 7', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'entries') <> 0 then
    raise exception 'TEST FAIL q14: queue not empty after drain';
  end if;
  v_snap := public.get_room_queue(v_room);
  if (v_snap->>'revision')::bigint <> 7 or jsonb_array_length(v_snap->'entries') <> 0 then
    raise exception 'TEST FAIL q14: re-read after drain %', v_snap;
  end if;

  -- q16: play next falls back to the front when the playing track is not queued.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  v_snap := public.enqueue_track(v_room, 7, 'sample-tone-440');
  perform set_config('request.jwt.claim.sub', v_uid_b::text, true);
  v_snap := public.enqueue_track_next(v_room, 8, 'sample-tone-220');
  if (v_snap->>'revision')::bigint <> 9 then
    raise exception 'TEST FAIL q16: revision %, want 9', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord),
         array_agg(e->>'added_by_name' order by ord),
         array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_names, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-220', 'sample-tone-440'] then
    raise exception 'TEST FAIL q16: order %, want [220 440]', v_tracks;
  end if;
  if v_names <> array['bob', 'alice'] then
    raise exception 'TEST FAIL q16: authors %, want [bob alice]', v_names;
  end if;
  if v_positions <> array[1, 2] then
    raise exception 'TEST FAIL q16: positions %, want [1 2]', v_positions;
  end if;
  if v_snap->>'updated_by_name' <> 'bob' or v_snap->>'updated_at' is null then
    raise exception 'TEST FAIL q16: editor fields %', v_snap;
  end if;

  -- q17: play next inserts immediately after the currently playing queue entry.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select * into v_pb
    from public.update_room_playback(v_room, 1, 'playing', 'sample-tone-440', 0, false);
  if v_pb.track_id <> 'sample-tone-440' or v_pb.revision <> 2 then
    raise exception 'TEST FAIL q17a: playback setup %, want 440 rev 2', v_pb;
  end if;
  v_snap := public.enqueue_track_next(v_room, 9, 'sample-tone-660');
  if (v_snap->>'revision')::bigint <> 10 then
    raise exception 'TEST FAIL q17: revision %, want 10', v_snap->>'revision';
  end if;
  select array_agg(e->>'track_id' order by ord),
         array_agg(e->>'added_by_name' order by ord),
         array_agg((e->>'position')::integer order by ord)
    into v_tracks, v_names, v_positions
    from jsonb_array_elements(v_snap->'entries') with ordinality as t(e, ord);
  if v_tracks <> array['sample-tone-220', 'sample-tone-440', 'sample-tone-660'] then
    raise exception 'TEST FAIL q17: order %, want [220 440 660]', v_tracks;
  end if;
  if v_names <> array['bob', 'alice', 'alice'] then
    raise exception 'TEST FAIL q17: authors %, want [bob alice alice]', v_names;
  end if;
  if v_positions <> array[1, 2, 3] then
    raise exception 'TEST FAIL q17: positions %, want [1 2 3]', v_positions;
  end if;
  if v_snap->>'updated_by_name' <> 'alice' then
    raise exception 'TEST FAIL q17: editor %, want alice', v_snap->>'updated_by_name';
  end if;

  -- q18: play next rejects stale revisions, invalid tracks, and null tracks.
  begin
    perform public.enqueue_track_next(v_room, 9, 'sample-tone-220');
    raise exception 'TEST FAIL q18a: stale play next accepted';
  exception when others then
    if sqlerrm not like '%queue_revision_conflict%' then raise; end if;
  end;
  begin
    perform public.enqueue_track_next(v_room, 10, 'bogus-track');
    raise exception 'TEST FAIL q18b: bogus play next accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.enqueue_track_next(v_room, 10, null);
    raise exception 'TEST FAIL q18c: null play next accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;

  -- q19: the queue cap also applies to play next.
  select id into v_full_room from public.create_room('M6 Full Room');
  for i in 1 .. 50 loop
    insert into public.shared_tracks (room_id, track_id, added_by, position)
    values (v_full_room, 'sample-tone-440', v_uid_a, i);
  end loop;
  begin
    perform public.enqueue_track(v_full_room, 0, 'sample-tone-220');
    raise exception 'TEST FAIL q19a: full queue accepted another track';
  exception when others then
    if sqlerrm not like '%queue_full%' then raise; end if;
  end;
  begin
    perform public.enqueue_track_next(v_full_room, 0, 'sample-tone-220');
    raise exception 'TEST FAIL q19b: full queue accepted play next';
  exception when others then
    if sqlerrm not like '%queue_full%' then raise; end if;
  end;
end;
$$;

commit;