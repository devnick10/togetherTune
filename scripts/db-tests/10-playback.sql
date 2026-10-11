-- Milestone 5: playback state machine, authorization, and optimistic
-- concurrency assertions. Run via scripts/db-tests/run.sh.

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
  v_pb public.room_playback;
begin
  -- t1: unauthenticated reads are denied.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.get_room_playback('ffffffff-ffff-ffff-ffff-ffffffffffff');
    raise exception 'TEST FAIL t1: anonymous get_room_playback allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  -- t2: alice creates a room.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select id into v_room from public.create_room('M5 Sync Room');
  if v_room is null then
    raise exception 'TEST FAIL t2: create_room returned null';
  end if;

  -- t3: initial read is the idle baseline at revision 0.
  select * into v_pb from public.get_room_playback(v_room);
  if v_pb.revision <> 0 or v_pb.status <> 'idle' then
    raise exception 'TEST FAIL t3: expected idle revision 0, got rev % status %', v_pb.revision, v_pb.status;
  end if;

  -- t4: a non-member cannot read playback state.
  perform set_config('request.jwt.claim.sub', v_uid_c::text, true);
  begin
    perform public.get_room_playback(v_room);
    raise exception 'TEST FAIL t4: non-member read allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  -- t5: a non-member cannot update playback state.
  begin
    perform public.update_room_playback(v_room, 0, 'playing', 'sample-tone-440', 0, false);
    raise exception 'TEST FAIL t5: non-member update allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  -- t6: first play transitions idle -> playing at revision 1.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select * into v_pb from public.update_room_playback(v_room, 0, 'playing', 'sample-tone-440', 0, false);
  if v_pb.revision <> 1 then
    raise exception 'TEST FAIL t6: first revision should be 1, got %', v_pb.revision;
  end if;
  if v_pb.status <> 'playing' or v_pb.track_id <> 'sample-tone-440' or v_pb.position_ms <> 0 then
    raise exception 'TEST FAIL t6: bad row after first play: %', v_pb;
  end if;
  if v_pb.updated_by is distinct from v_uid_a then
    raise exception 'TEST FAIL t6: updated_by not set to actor';
  end if;

  -- t7: pause keeps position and bumps to revision 2 (play/pause never moves the playhead).
  select * into v_pb from public.update_room_playback(v_room, 1, 'paused', null, 0, false);
  if v_pb.revision <> 2 or v_pb.status <> 'paused' or v_pb.position_ms <> 0 then
    raise exception 'TEST FAIL t7: %', v_pb;
  end if;

  -- t8: a stale expected revision is rejected.
  begin
    perform public.update_room_playback(v_room, 1, 'playing', 'sample-tone-220', 0, false);
    raise exception 'TEST FAIL t8: stale revision accepted';
  exception when others then
    if sqlerrm not like '%revision_conflict%' then raise; end if;
  end;

  -- t9: an explicit seek replaces the playhead without changing the track.
  select * into v_pb from public.update_room_playback(v_room, 2, 'playing', null, 5000, true);
  if v_pb.revision <> 3 or v_pb.position_ms <> 5000 or v_pb.track_id <> 'sample-tone-440' then
    raise exception 'TEST FAIL t9: %', v_pb;
  end if;

  -- t10: bob joins and can also control playback.
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_uid_b, 'member');
  perform set_config('request.jwt.claim.sub', v_uid_b::text, true);
  select * into v_pb from public.update_room_playback(v_room, 3, 'paused', null, 0, false);
  if v_pb.revision <> 4 or v_pb.status <> 'paused' or v_pb.position_ms <> 5000 then
    raise exception 'TEST FAIL t10: %', v_pb;
  end if;

  -- t11: resuming play leaves the playhead untouched.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select * into v_pb from public.update_room_playback(v_room, 4, 'playing', null, 0, false);
  if v_pb.revision <> 5 or v_pb.position_ms <> 5000 then
    raise exception 'TEST FAIL t11: %', v_pb;
  end if;

  -- t12: changing track restarts from the supplied position, revision 6.
  select * into v_pb from public.update_room_playback(v_room, 5, 'playing', 'sample-tone-660', 1100, false);
  if v_pb.revision <> 6 or v_pb.track_id <> 'sample-tone-660' or v_pb.position_ms <> 1100 then
    raise exception 'TEST FAIL t12: %', v_pb;
  end if;

  -- t13: a member who leaves loses write access.
  perform set_config('request.jwt.claim.sub', v_uid_b::text, true);
  perform public.leave_room(v_room);
  begin
    perform public.update_room_playback(v_room, 6, 'paused', null, 0, false);
    raise exception 'TEST FAIL t13: ex-member update allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  -- t14: invalid status, track, and position are rejected.
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  begin
    perform public.update_room_playback(v_room, 6, 'rewinding', null, 0, false);
    raise exception 'TEST FAIL t14a: invalid status accepted';
  exception when others then
    if sqlerrm not like '%invalid_status%' then raise; end if;
  end;
  begin
    perform public.update_room_playback(v_room, 6, 'playing', 'bogus-track', 0, false);
    raise exception 'TEST FAIL t14b: invalid track accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.update_room_playback(v_room, 6, 'playing', null, 999999999, true);
    raise exception 'TEST FAIL t14c: invalid position accepted';
  exception when others then
    if sqlerrm not like '%invalid_position%' then raise; end if;
  end;
end;
$$;

commit;