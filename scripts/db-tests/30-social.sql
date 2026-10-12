-- Milestone 7: friendships, notifications, and listening-history assertions.
-- Run via scripts/db-tests/run.sh, after 20-queue.sql.
--
-- These blocks run as the superuser (they exercise RPC behavior, not RLS).
-- Row-level-security and privilege checks live in run.sh under `set role
-- authenticated`, matching the Milestone 5/6 split.

\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'alice@test'),
  ('00000000-0000-0000-0000-000000000002', 'bob@test'),
  ('00000000-0000-0000-0000-000000000003', 'carol@test'),
  ('00000000-0000-0000-0000-000000000004', 'dave@test'),
  ('00000000-0000-0000-0000-000000000005', 'erin@test'),
  ('00000000-0000-0000-0000-000000000006', 'frank@test')
on conflict (id) do nothing;

-- handle_new_user already created these profiles, so set deterministic handles.
update public.profiles set username = 'alice_t', display_name = 'Alice'
  where id = '00000000-0000-0000-0000-000000000001';
update public.profiles set username = 'bob_t', display_name = 'Bob'
  where id = '00000000-0000-0000-0000-000000000002';
update public.profiles set username = 'carol_t', display_name = 'Carol'
  where id = '00000000-0000-0000-0000-000000000003';
update public.profiles set username = 'dave_t', display_name = 'Dave'
  where id = '00000000-0000-0000-0000-000000000004';
update public.profiles set username = 'erin_t', display_name = 'Erin'
  where id = '00000000-0000-0000-0000-000000000005';
update public.profiles set username = 'frank_t', display_name = 'Frank'
  where id = '00000000-0000-0000-0000-000000000006';

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-000000000001';
  v_b uuid := '00000000-0000-0000-0000-000000000002';
  v_c uuid := '00000000-0000-0000-0000-000000000003';
  v_d uuid := '00000000-0000-0000-0000-000000000004';
  v_e uuid := '00000000-0000-0000-0000-000000000005';
  v_f uuid := '00000000-0000-0000-0000-000000000006';
  v_fs public.friendships;
  v_fs2 public.friendships;
  v_fid uuid;
  v_fid_alice_frank uuid;
  v_fid_carol_bob uuid;
  v_notif_id uuid;
  v_read_at timestamptz;
  v_count bigint;
  v_n public.notifications;
  v_room uuid;
  v_join_room uuid;
  v_pb public.room_playback;
  v_hist bigint;
begin
  -------------------------------------------------------------------
  -- Friendships
  -------------------------------------------------------------------

  -- s1: anonymous requests are denied.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.request_friend(v_e);
    raise exception 'TEST FAIL s1: anonymous request allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  -- s2: null and unknown targets are rejected.
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  begin
    perform public.request_friend(null);
    raise exception 'TEST FAIL s2a: null target allowed';
  exception when others then
    if sqlerrm not like '%invalid_target%' then raise; end if;
  end;
  begin
    perform public.request_friend('ffffffff-ffff-ffff-ffff-ffffffffffff');
    raise exception 'TEST FAIL s2b: unknown target allowed';
  exception when others then
    if sqlerrm not like '%invalid_target%' then raise; end if;
  end;

  -- s3: you cannot befriend yourself.
  begin
    perform public.request_friend(v_d);
    raise exception 'TEST FAIL s3: self friend allowed';
  exception when others then
    if sqlerrm not like '%cannot_friend_self%' then raise; end if;
  end;

  -- s4: dave requests erin, creating a pending row.
  select * into v_fs from public.request_friend(v_e);
  if v_fs.status <> 'pending' or v_fs.requester_id <> v_d or v_fs.addressee_id <> v_e then
    raise exception 'TEST FAIL s4: unexpected row %', v_fs;
  end if;
  v_fid := v_fs.id;

  -- s5: erin is notified, and the server-built payload describes the requester.
  select count(*) into v_count from public.notifications
    where user_id = v_e and type = 'friend_request' and actor_id = v_d;
  if v_count <> 1 then
    raise exception 'TEST FAIL s5: erin friend_request count %', v_count;
  end if;
  select * into v_n from public.notifications
    where user_id = v_e and type = 'friend_request' limit 1;
  if v_n.payload ->> 'friendship_id' <> v_fid::text then
    raise exception 'TEST FAIL s5: payload friendship_id %', v_n.payload;
  end if;
  if v_n.payload ->> 'username' <> 'dave_t' or v_n.payload ->> 'display_name' <> 'Dave' then
    raise exception 'TEST FAIL s5: payload actor %', v_n.payload;
  end if;

  -- s6: duplicate requests are rejected in both directions, without new notices.
  begin
    perform public.request_friend(v_e);
    raise exception 'TEST FAIL s6a: duplicate same-direction allowed';
  exception when others then
    if sqlerrm not like '%duplicate_request%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_e::text, true);
  begin
    perform public.request_friend(v_d);
    raise exception 'TEST FAIL s6b: reversed duplicate allowed';
  exception when others then
    if sqlerrm not like '%duplicate_request%' then raise; end if;
  end;
  select count(*) into v_count from public.notifications
    where user_id = v_e and type = 'friend_request';
  if v_count <> 1 then
    raise exception 'TEST FAIL s6c: duplicate produced notifications %', v_count;
  end if;

  -- s7: non-participants cannot accept or cancel.
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.respond_to_friend_request(v_fid, true);
    raise exception 'TEST FAIL s7a: non-participant accept allowed';
  exception when others then
    if sqlerrm not like '%not_a_participant%' then raise; end if;
  end;
  begin
    perform public.cancel_friend_request(v_fid);
    raise exception 'TEST FAIL s7b: non-participant cancel allowed';
  exception when others then
    if sqlerrm not like '%not_a_participant%' then raise; end if;
  end;

  -- s8: the addressee accepts; the requester is notified about the accepter.
  perform set_config('request.jwt.claim.sub', v_e::text, true);
  select * into v_fs2 from public.respond_to_friend_request(v_fid, true);
  if v_fs2.status <> 'accepted' then
    raise exception 'TEST FAIL s8: status after accept %', v_fs2.status;
  end if;
  select count(*) into v_count from public.notifications
    where user_id = v_d and type = 'friend_accepted' and actor_id = v_e;
  if v_count <> 1 then
    raise exception 'TEST FAIL s5/s8: dave friend_accepted count %', v_count;
  end if;
  select * into v_n from public.notifications
    where user_id = v_d and type = 'friend_accepted' limit 1;
  if v_n.payload ->> 'username' <> 'erin_t' then
    raise exception 'TEST FAIL s8: accepted payload actor %', v_n.payload;
  end if;

  -- s9: invalid transitions and re-requests on an accepted pair are rejected.
  begin
    perform public.respond_to_friend_request(v_fid, true);
    raise exception 'TEST FAIL s9a: double accept allowed';
  exception when others then
    if sqlerrm not like '%invalid_state%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  begin
    perform public.respond_to_friend_request(v_fid, false);
    raise exception 'TEST FAIL s9b: requester accept/reject allowed';
  exception when others then
    if sqlerrm not like '%not_a_participant%' then raise; end if;
  end;
  begin
    perform public.cancel_friend_request(v_fid);
    raise exception 'TEST FAIL s9c: cancel of accepted allowed';
  exception when others then
    if sqlerrm not like '%invalid_state%' then raise; end if;
  end;
  begin
    perform public.request_friend(v_e);
    raise exception 'TEST FAIL s9d: re-request of accepted allowed';
  exception when others then
    if sqlerrm not like '%already_friends%' then raise; end if;
  end;

  -- s10: rejection is terminal for the unordered pair.
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select * into v_fs from public.request_friend(v_f);
  v_fid_alice_frank := v_fs.id;
  perform set_config('request.jwt.claim.sub', v_f::text, true);
  select * into v_fs2 from public.respond_to_friend_request(v_fid_alice_frank, false);
  if v_fs2.status <> 'rejected' then
    raise exception 'TEST FAIL s10: reject status %', v_fs2.status;
  end if;
  select count(*) into v_count from public.notifications
    where user_id = v_a and type = 'friend_rejected' and actor_id = v_f;
  if v_count <> 1 then
    raise exception 'TEST FAIL s10: alice friend_rejected count %', v_count;
  end if;
  begin
    perform public.request_friend(v_a);
    raise exception 'TEST FAIL s10: rejectee re-request allowed';
  exception when others then
    if sqlerrm not like '%duplicate_request%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  begin
    perform public.request_friend(v_f);
    raise exception 'TEST FAIL s10: requester re-request allowed';
  exception when others then
    if sqlerrm not like '%duplicate_request%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_f::text, true);
  begin
    perform public.respond_to_friend_request(v_fid_alice_frank, true);
    raise exception 'TEST FAIL s10: accept of rejected allowed';
  exception when others then
    if sqlerrm not like '%invalid_state%' then raise; end if;
  end;

  -- s11: a cancelled request may be re-activated only by its original requester.
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  select * into v_fs from public.request_friend(v_b);
  v_fid_carol_bob := v_fs.id;
  select * into v_fs2 from public.cancel_friend_request(v_fid_carol_bob);
  if v_fs2.status <> 'cancelled' then
    raise exception 'TEST FAIL s11: cancel status %', v_fs2.status;
  end if;
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.request_friend(v_c);
    raise exception 'TEST FAIL s11: addressee re-request of cancelled allowed';
  exception when others then
    if sqlerrm not like '%duplicate_request%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  select * into v_fs2 from public.request_friend(v_b);
  if v_fs2.status <> 'pending' or v_fs2.id <> v_fid_carol_bob or v_fs2.requester_id <> v_c then
    raise exception 'TEST FAIL s11: re-activation %', v_fs2;
  end if;

  -- s12: list_friendships reports the other participant and direction.
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select count(*) into v_count from public.list_friendships()
    where other_user_id = v_e and status = 'accepted' and incoming = false
      and other_username = 'erin_t' and other_display_name = 'Erin';
  if v_count <> 1 then
    raise exception 'TEST FAIL s12a: dave list_friendships erin %', v_count;
  end if;
  perform set_config('request.jwt.claim.sub', v_e::text, true);
  select count(*) into v_count from public.list_friendships()
    where other_user_id = v_d and status = 'accepted' and incoming = true
      and other_username = 'dave_t';
  if v_count <> 1 then
    raise exception 'TEST FAIL s12b: erin list_friendships dave %', v_count;
  end if;

  -------------------------------------------------------------------
  -- Notifications: read/write is recipient-only
  -------------------------------------------------------------------

  select id into v_notif_id from public.notifications
    where user_id = v_e and type = 'friend_request' limit 1;

  -- s13: a non-recipient's mark calls are safe no-ops on someone else's row.
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  perform public.mark_notifications_read(array[v_notif_id]);
  perform public.mark_all_notifications_read();
  select read_at into v_read_at from public.notifications where id = v_notif_id;
  if v_read_at is not null then
    raise exception 'TEST FAIL s13: dave marked erin''s notification read';
  end if;

  -- s13b: the recipient can mark their own row read.
  perform set_config('request.jwt.claim.sub', v_e::text, true);
  perform public.mark_notifications_read(array[v_notif_id]);
  select read_at into v_read_at from public.notifications where id = v_notif_id;
  if v_read_at is null then
    raise exception 'TEST FAIL s13b: erin could not mark her own notification read';
  end if;

  -- s13c: unknown ids are safe no-ops.
  perform public.mark_notifications_read(array[gen_random_uuid()]);

  -- s13d: list_notifications only ever returns the caller's rows.
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  select count(*) into v_count from public.list_notifications();
  if v_count <> 0 then
    raise exception 'TEST FAIL s13d: carol sees % notifications', v_count;
  end if;
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select count(*) into v_count from public.list_notifications();
  if v_count <> 1 then
    raise exception 'TEST FAIL s13d: dave sees % notifications', v_count;
  end if;

  -------------------------------------------------------------------
  -- Listening history: derived from playback transitions
  -------------------------------------------------------------------

  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select id into v_room from public.create_room('M7 Sync Room');
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_e, 'member');

  -- t16: idle -> playing opens one session per present member.
  select * into v_pb from public.update_room_playback(v_room, 0, 'playing', 'sample-tone-440', 0, false);
  select count(*) into v_hist from public.listening_history
    where room_id = v_room and track_id = 'sample-tone-440' and ended_at is null;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t16: open rows after play %', v_hist;
  end if;
  select count(distinct user_id) into v_count from public.listening_history
    where room_id = v_room and ended_at is null;
  if v_count <> 2 then
    raise exception 'TEST FAIL t16: open sessions for % users', v_count;
  end if;

  -- t17: pausing closes the open sessions but keeps the rows.
  select * into v_pb from public.update_room_playback(v_room, v_pb.revision, 'paused', null, 0, false);
  select count(*) into v_hist from public.listening_history where room_id = v_room and ended_at is null;
  if v_hist <> 0 then
    raise exception 'TEST FAIL t17: open rows after pause %', v_hist;
  end if;
  select count(*) into v_hist from public.listening_history where room_id = v_room;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t17: total rows after pause %', v_hist;
  end if;

  -- t18: changing track while paused opens nothing.
  select * into v_pb from public.update_room_playback(v_room, v_pb.revision, 'paused', 'sample-tone-220', 0, false);
  select count(*) into v_hist from public.listening_history where room_id = v_room;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t18: rows after paused track change %', v_hist;
  end if;

  -- t19: resuming opens a new session for the current track.
  select * into v_pb from public.update_room_playback(v_room, v_pb.revision, 'playing', null, 0, false);
  if v_pb.track_id <> 'sample-tone-220' then
    raise exception 'TEST FAIL t19: resumed track %', v_pb.track_id;
  end if;
  select count(*) into v_hist from public.listening_history
    where room_id = v_room and track_id = 'sample-tone-220' and ended_at is null;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t19: open rows after resume %', v_hist;
  end if;

  -- t20: changing track while playing closes the old session and opens a new one.
  select * into v_pb from public.update_room_playback(v_room, v_pb.revision, 'playing', 'sample-tone-660', 0, false);
  select count(*) into v_hist from public.listening_history
    where room_id = v_room and track_id = 'sample-tone-220' and ended_at is null;
  if v_hist <> 0 then
    raise exception 'TEST FAIL t20: old session still open %', v_hist;
  end if;
  select count(*) into v_hist from public.listening_history
    where room_id = v_room and track_id = 'sample-tone-660' and ended_at is null;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t20: new session rows %', v_hist;
  end if;

  -- t21: seeking within the playing track is not a session boundary.
  select * into v_pb from public.update_room_playback(v_room, v_pb.revision, 'playing', null, 5000, true);
  select count(*) into v_hist from public.listening_history where room_id = v_room;
  if v_hist <> 6 then
    raise exception 'TEST FAIL t21: rows after seek %', v_hist;
  end if;

  -- t22: nobody holds two open sessions (the partial unique index backstop).
  select count(*) into v_count from (
    select user_id from public.listening_history
    where room_id = v_room and ended_at is null
    group by user_id having count(*) > 1
  ) dup;
  if v_count <> 0 then
    raise exception 'TEST FAIL t22: % users with duplicate open sessions', v_count;
  end if;

  -- t22b: list_recent_listening returns the caller's sessions, newest data only.
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select count(*) into v_count from public.list_recent_listening() where room_id = v_room;
  if v_count <> 3 then
    raise exception 'TEST FAIL t22b: dave recent rows %', v_count;
  end if;
  if not exists (
    select 1 from public.list_recent_listening()
    where track_id = 'sample-tone-660' and track_title = 'Bright tone (660 Hz)'
  ) then
    raise exception 'TEST FAIL t22b: recent listening missing catalog title';
  end if;
  perform set_config('request.jwt.claim.sub', v_e::text, true);
  select count(*) into v_count from public.list_recent_listening() where room_id = v_room;
  if v_count <> 3 then
    raise exception 'TEST FAIL t22b: erin recent rows %', v_count;
  end if;
  perform set_config('request.jwt.claim.sub', v_f::text, true);
  select count(*) into v_count from public.list_recent_listening();
  if v_count <> 0 then
    raise exception 'TEST FAIL t22b: frank has % recent rows', v_count;
  end if;

  -- t23: the owner leaving closes the room and any open sessions.
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  perform public.leave_room(v_room);
  select count(*) into v_hist from public.listening_history where room_id = v_room and ended_at is null;
  if v_hist <> 0 then
    raise exception 'TEST FAIL t23: open rows after owner leave %', v_hist;
  end if;

  -- t24: members joining mid-session get no row for the running session, but do
  -- appear in the next one (documented limitation).
  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select id into v_join_room from public.create_room('M7 Join Room');
  select * into v_pb from public.update_room_playback(v_join_room, 0, 'playing', 'sample-tone-440', 0, false);
  select count(*) into v_hist from public.listening_history
    where room_id = v_join_room and track_id = 'sample-tone-440' and ended_at is null;
  if v_hist <> 1 then
    raise exception 'TEST FAIL t24: first session rows %', v_hist;
  end if;

  -- erin joins while the session is already running.
  insert into public.room_members (room_id, user_id, role)
  values (v_join_room, v_e, 'member');
  select count(*) into v_count from public.listening_history
    where room_id = v_join_room and user_id = v_e and track_id = 'sample-tone-440';
  if v_count <> 0 then
    raise exception 'TEST FAIL t24: mid-session joiner got a row %', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_d::text, true);
  select * into v_pb from public.update_room_playback(v_join_room, v_pb.revision, 'paused', null, 0, false);
  select * into v_pb from public.update_room_playback(v_join_room, v_pb.revision, 'playing', 'sample-tone-660', 0, false);
  select count(*) into v_hist from public.listening_history
    where room_id = v_join_room and track_id = 'sample-tone-660' and ended_at is null;
  if v_hist <> 2 then
    raise exception 'TEST FAIL t24: next session rows %', v_hist;
  end if;
  select count(*) into v_count from public.listening_history
    where room_id = v_join_room and user_id = v_e and track_id = 'sample-tone-440';
  if v_count <> 0 then
    raise exception 'TEST FAIL t24: erin retroactively got a first-session row %', v_count;
  end if;
end;
$$;

commit;
