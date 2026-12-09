\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000b001', 'm14alice@test'),
  ('00000000-0000-0000-0000-00000000b002', 'm14bob@test'),
  ('00000000-0000-0000-0000-00000000b003', 'm14carol@test')
on conflict (id) do nothing;

update public.profiles set username = 'm14_alice', display_name = 'M14 Alice'
  where id = '00000000-0000-0000-0000-00000000b001';
update public.profiles set username = 'm14_bob', display_name = 'M14 Bob'
  where id = '00000000-0000-0000-0000-00000000b002';
update public.profiles set username = 'm14_carol', display_name = 'M14 Carol'
  where id = '00000000-0000-0000-0000-00000000b003';

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-00000000b001';
  v_b uuid := '00000000-0000-0000-0000-00000000b002';
  v_c uuid := '00000000-0000-0000-0000-00000000b003';
  v_room uuid;
  v_closed_room uuid;
  v_msg uuid;
  v_body text;
  v_count bigint;
  v_cursor_at timestamptz;
  v_cursor_id uuid;
  v_pb public.room_playback;
  i integer;
begin
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select id into v_room from public.create_room('M14 Social Room');
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_b, 'member');

  v_msg := public.send_room_message(v_room, '  hello room  ');
  select body into v_body from public.room_feed_items where id = v_msg;
  if v_body <> 'hello room' then
    raise exception 'TEST FAIL m1: message was not trimmed';
  end if;
  select count(*) into v_count from public.room_feed_items
    where id = v_msg and kind = 'message' and actor_id = v_a and activity_type is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL m1: unexpected message row';
  end if;

  begin
    perform public.send_room_message(v_room, '   ');
    raise exception 'TEST FAIL m2: blank message accepted';
  exception when others then
    if sqlerrm not like '%invalid_message%' then raise; end if;
  end;
  begin
    perform public.send_room_message(v_room, repeat('a', 501));
    raise exception 'TEST FAIL m2: oversized message accepted';
  exception when others then
    if sqlerrm not like '%invalid_message%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.send_room_message(v_room, 'not allowed');
    raise exception 'TEST FAIL m3: non-member message accepted';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;
  begin
    perform public.list_room_feed(v_room);
    raise exception 'TEST FAIL m3: non-member feed read allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  select count(*) into v_count from public.list_room_feed(v_room)
    where id = v_msg
      and actor_id = v_a
      and actor_username = 'm14_alice'
      and actor_display_name = 'M14 Alice'
      and body = 'hello room';
  if v_count <> 1 then
    raise exception 'TEST FAIL m4: member feed read %', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_a::text, true);
  insert into public.room_feed_items (room_id, kind, actor_id, body, created_at)
  select v_room, 'message', v_a, 'page ' || s.i,
    timestamptz '2026-01-01 00:00:00+00' + make_interval(secs => s.i)
  from generate_series(1, 35) as s(i);

  select count(*) into v_count from public.list_room_feed(v_room);
  if v_count <> 30 then
    raise exception 'TEST FAIL m5: first page size %', v_count;
  end if;
  select created_at, id into v_cursor_at, v_cursor_id
    from public.list_room_feed(v_room)
    order by created_at asc, id asc
    limit 1;
  select count(*) into v_count from public.list_room_feed(v_room, v_cursor_at, v_cursor_id);
  if v_count <> 6 then
    raise exception 'TEST FAIL m5: second page size %', v_count;
  end if;

  insert into public.room_feed_items (room_id, kind, actor_id, body, created_at)
  select v_room, 'message', v_a, 'retention ' || s.i,
    timestamptz '2025-01-01 00:00:00+00' + make_interval(secs => s.i)
  from generate_series(1, 205) as s(i);
  perform public.prune_room_feed(v_room);
  select count(*) into v_count from public.room_feed_items where room_id = v_room;
  if v_count <> 200 then
    raise exception 'TEST FAIL m6: retention kept % rows', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  for i in 1 .. 20 loop
    perform public.send_room_message(v_room, 'rate ' || i);
  end loop;
  begin
    perform public.send_room_message(v_room, 'rate 21');
    raise exception 'TEST FAIL m7: message rate limit not enforced';
  exception when others then
    if sqlerrm not like '%rate_limited%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform public.enqueue_track(v_room, 0, 'sample-tone-440');
  select count(*) into v_count from public.room_feed_items
    where room_id = v_room
      and kind = 'activity'
      and activity_type = 'queue_updated'
      and actor_id = v_a;
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: queue activity count %', v_count;
  end if;

  select * into v_pb from public.update_room_playback(
    v_room, 0, 'playing', 'sample-tone-440', 0, false
  );
  select * into v_pb from public.update_room_playback(
    v_room, v_pb.revision, 'paused', null, 0, false
  );
  select * into v_pb from public.update_room_playback(
    v_room, v_pb.revision, 'playing', null, 0, false
  );
  select * into v_pb from public.update_room_playback(
    v_room, v_pb.revision, 'idle', null, 0, false
  );

  select count(*) into v_count from public.room_feed_items
    where room_id = v_room
      and activity_type = 'playback_started'
      and actor_id = v_a
      and track_id = 'sample-tone-440';
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: playback_started count %', v_count;
  end if;
  select count(*) into v_count from public.room_feed_items
    where room_id = v_room and activity_type = 'playback_paused'
      and actor_id = v_a and track_id = 'sample-tone-440';
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: playback_paused count %', v_count;
  end if;
  select count(*) into v_count from public.room_feed_items
    where room_id = v_room and activity_type = 'playback_resumed'
      and actor_id = v_a and track_id = 'sample-tone-440';
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: playback_resumed count %', v_count;
  end if;
  select count(*) into v_count from public.room_feed_items
    where room_id = v_room and activity_type = 'playback_stopped'
      and actor_id = v_a and track_id is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: playback_stopped count %', v_count;
  end if;

  select count(*) into v_count from public.list_room_feed(v_room)
    where activity_type = 'playback_started'
      and track_title = 'Middle tone (440 Hz)'
      and actor_username = 'm14_alice';
  if v_count <> 1 then
    raise exception 'TEST FAIL m8: activity feed join %', v_count;
  end if;

  select count(*) into v_count from public.list_room_reactable_tracks(v_room)
    where track_id = 'sample-tone-440'
      and title = 'Middle tone (440 Hz)'
      and 'Now playing' = any(sources)
      and 'Queue' = any(sources);
  if v_count <> 1 then
    raise exception 'TEST FAIL m9: reactable track sources %', v_count;
  end if;

  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'like');
  select count(*) into v_count from public.list_room_song_reactions(v_room)
    where track_id = 'sample-tone-440'
      and reaction = 'like'
      and reaction_count = 1
      and reacted;
  if v_count <> 1 then
    raise exception 'TEST FAIL m10: like was not recorded';
  end if;
  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'like');
  select count(*) into v_count from public.room_song_reactions
    where room_id = v_room and user_id = v_a and track_id = 'sample-tone-440';
  if v_count <> 0 then
    raise exception 'TEST FAIL m10: like did not toggle off';
  end if;

  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'like');
  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'dislike');
  select count(*) into v_count from public.room_song_reactions
    where room_id = v_room and user_id = v_a and track_id = 'sample-tone-440'
      and reaction = 'like';
  if v_count <> 0 then
    raise exception 'TEST FAIL m11: like and dislike coexisted';
  end if;
  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'replay');
  select count(*) into v_count from public.room_song_reactions
    where room_id = v_room and user_id = v_a and track_id = 'sample-tone-440'
      and reaction in ('dislike', 'replay');
  if v_count <> 2 then
    raise exception 'TEST FAIL m11: dislike/replay independence %', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'dislike');
  select count(*) into v_count from public.list_room_song_reactions(v_room)
    where track_id = 'sample-tone-440'
      and reaction = 'dislike'
      and reaction_count = 2
      and reacted;
  if v_count <> 1 then
    raise exception 'TEST FAIL m12: bob dislike summary %', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select count(*) into v_count from public.list_room_song_reactions(v_room)
    where track_id = 'sample-tone-440'
      and reaction = 'dislike'
      and reaction_count = 2
      and reacted;
  if v_count <> 1 then
    raise exception 'TEST FAIL m12: alice dislike viewer flag %', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'like');
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select count(*) into v_count from public.list_room_song_reactions(v_room)
    where track_id = 'sample-tone-440'
      and reaction = 'like'
      and reaction_count = 1
      and not reacted;
  if v_count <> 1 then
    raise exception 'TEST FAIL m12: alice like viewer flag %', v_count;
  end if;

  begin
    perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'heart');
    raise exception 'TEST FAIL m13: invalid reaction accepted';
  exception when others then
    if sqlerrm not like '%invalid_reaction%' then raise; end if;
  end;
  begin
    perform public.toggle_room_song_reaction(v_room, 'sample-tone-660', 'like');
    raise exception 'TEST FAIL m13: non-reactable track accepted';
  exception when others then
    if sqlerrm not like '%track_not_reactable%' then raise; end if;
  end;
  begin
    perform public.toggle_room_song_reaction(v_room, 'missing-track', 'like');
    raise exception 'TEST FAIL m13: unknown track accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.toggle_room_song_reaction(v_room, 'sample-tone-440', 'like');
    raise exception 'TEST FAIL m14: non-member reaction accepted';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;
  begin
    perform public.list_room_song_reactions(v_room);
    raise exception 'TEST FAIL m14: non-member reactions read allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select id into v_closed_room from public.create_room('M14 Closed Room');
  update public.rooms set status = 'closed' where id = v_closed_room;
  begin
    perform public.send_room_message(v_closed_room, 'closed room');
    raise exception 'TEST FAIL m15: closed room accepted a message';
  exception when others then
    if sqlerrm not like '%room_not_active%' then raise; end if;
  end;
end;
$$;

commit;
