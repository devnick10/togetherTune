\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c001', 'm15alice@test'),
  ('00000000-0000-0000-0000-00000000c002', 'm15bob@test')
on conflict (id) do nothing;

insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000c001', 'm15_alice', 'M15 Alice'),
  ('00000000-0000-0000-0000-00000000c002', 'm15_bob', 'M15 Bob')
on conflict (id) do update
  set username = excluded.username,
      display_name = excluded.display_name;

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-00000000c001';
  v_b uuid := '00000000-0000-0000-0000-00000000c002';
  v_room uuid;
  v_playlist uuid;
  v_snap jsonb;
  v_pb public.room_playback;
  v_count bigint;
  v_key text := 'audius:YmJWK';
  v_catalog text;
  v_title text;
  v_duration text;
  v_history_id uuid;
begin
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select id into v_room from public.create_room('M15 Audius Room');
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_b, 'member');

  v_snap := public.enqueue_track(v_room, 0, v_key);
  select count(*) into v_count from public.tracks
    where catalog_key = v_key
      and provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL a1: reference-only track row not stored';
  end if;
  select count(*) into v_count from public.shared_tracks
    where room_id = v_room and track_id = v_key;
  if v_count <> 1 then
    raise exception 'TEST FAIL a2: audius queue reference missing';
  end if;
  select count(*) into v_count
    from jsonb_array_elements(public.queue_snapshot(v_room)->'entries') as t(p)
    where p->>'track_id' = v_key;
  if v_count <> 1 then
    raise exception 'TEST FAIL a3: queue snapshot missing audius id';
  end if;

  begin
    perform public.enqueue_track(v_room, 1, 'audius:bad key');
    raise exception 'TEST FAIL a4: malformed audius key accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.enqueue_track(v_room, 1, 'sample-does-not-exist');
    raise exception 'TEST FAIL a5: unknown sample key accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;

  select * into v_pb from public.update_room_playback(
    v_room, 0, 'playing', v_key, 0, false
  );
  if v_pb.track_id is distinct from v_key or v_pb.status <> 'playing' then
    raise exception 'TEST FAIL a6: audius playback reference not stored';
  end if;

  v_snap := public.create_playlist(v_room, 0, 'Audius list');
  select (p->>'id')::uuid into v_playlist
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    limit 1;

  v_snap := public.add_playlist_track(v_room, 1, v_playlist, 'audius', v_key);
  select count(*) into v_count from public.playlist_tracks
    where playlist_id = v_playlist
      and catalog_key = v_key
      and provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL a7: playlist reference metadata was not null';
  end if;
  select p->'tracks'->0->>'catalog_key', p->'tracks'->0->>'title', p->'tracks'->0->>'duration_ms'
    into v_catalog, v_title, v_duration
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    where p->>'id' = v_playlist::text;
  if v_catalog <> v_key or v_title is not null or v_duration is not null then
    raise exception 'TEST FAIL a8: playlist snapshot persisted metadata';
  end if;

  begin
    perform public.add_playlist_track(v_room, 2, v_playlist, 'audius', 'sample-tone-440');
    raise exception 'TEST FAIL a9: provider/key mismatch accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.add_playlist_track(v_room, 2, v_playlist, 'sample', v_key);
    raise exception 'TEST FAIL a10: sample/audius mismatch accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;

  select count(*) into v_count from public.list_room_reactable_tracks(v_room)
    where track_id = v_key
      and title is null
      and 'Now playing' = any(sources)
      and 'Queue' = any(sources)
      and ('Playlist: Audius list') = any(sources);
  if v_count <> 1 then
    raise exception 'TEST FAIL a11: reactable audius sources %', v_count;
  end if;

  select id into v_history_id from public.listening_history
    where user_id = v_a and room_id = v_room and track_id = v_key and ended_at is null;
  if v_history_id is null then
    raise exception 'TEST FAIL a12: audius listening session missing';
  end if;

  select count(*) into v_count from public.list_recent_listening(20)
    where id = v_history_id
      and track_id = v_key
      and track_title is null
      and duration_ms is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL a13: recent listening did not tolerate audius metadata';
  end if;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c001';
do $$
begin
  begin
    perform public.ensure_track_reference('audius', 'audius:YmJWK');
    raise exception 'TEST FAIL a14: ensure_track_reference callable by authenticated';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ensure_track_reference_for_key('audius:YmJWK');
    raise exception 'TEST FAIL a15: ensure_track_reference_for_key callable by authenticated';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.track_provider_for_catalog_key('audius:YmJWK');
    raise exception 'TEST FAIL a16: provider helper callable by authenticated';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

commit;
