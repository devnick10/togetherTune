\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a001', 'm12-alice@test'),
  ('00000000-0000-0000-0000-00000000a002', 'm12-bob@test'),
  ('00000000-0000-0000-0000-00000000a003', 'm12-carol@test'),
  ('00000000-0000-0000-0000-00000000a004', 'm12-owner@test')
on conflict (id) do nothing;

insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000a001', 'm12_alice', 'M12 Alice'),
  ('00000000-0000-0000-0000-00000000a002', 'm12_bob', 'M12 Bob'),
  ('00000000-0000-0000-0000-00000000a003', 'm12_carol', 'M12 Carol'),
  ('00000000-0000-0000-0000-00000000a004', 'm12_owner', 'M12 Owner')
on conflict (id) do update
  set username = excluded.username,
      display_name = excluded.display_name;

do $$
declare
  v_uid_a uuid := '00000000-0000-0000-0000-00000000a001';
  v_uid_b uuid := '00000000-0000-0000-0000-00000000a002';
  v_uid_c uuid := '00000000-0000-0000-0000-00000000a003';
  v_uid_d uuid := '00000000-0000-0000-0000-00000000a004';
  v_room uuid;
  v_cross_room uuid;
  v_cap_room uuid;
  v_cap_playlist uuid;
  v_snap jsonb;
  v_p1 uuid;
  v_p2 uuid;
  v_cross_playlist uuid;
  v_t1 uuid;
  v_t2 uuid;
  v_tracks text[];
  v_positions integer[];
  v_name text;
  v_title text;
  v_duration text;
  v_catalog text;
  v_one_added uuid;
  v_one_added_name text;
  i integer;
begin
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.get_room_playlists('ffffffff-ffff-ffff-ffff-ffffffffffff');
    raise exception 'TEST FAIL p1a: anonymous read allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;
  begin
    perform public.create_playlist('ffffffff-ffff-ffff-ffff-ffffffffffff', 0, 'Nope');
    raise exception 'TEST FAIL p1b: anonymous create allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  select id into v_room from public.create_room('M12 Playlist Room');
  insert into public.room_members (room_id, user_id, role)
  values (v_room, v_uid_b, 'member');

  v_snap := public.get_room_playlists(v_room);
  if (v_snap->>'revision')::bigint <> 0 then
    raise exception 'TEST FAIL p2a: baseline revision %, want 0', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'playlists') <> 0 then
    raise exception 'TEST FAIL p2b: baseline playlists not empty';
  end if;

  perform set_config('request.jwt.claim.sub', v_uid_c::text, true);
  begin
    perform public.get_room_playlists(v_room);
    raise exception 'TEST FAIL p3a: non-member read allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;
  begin
    perform public.create_playlist(v_room, 0, 'Intruder');
    raise exception 'TEST FAIL p3b: non-member create allowed';
  exception when others then
    if sqlerrm not like '%not_a_member%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  v_snap := public.create_playlist(v_room, 0, '  Road trip  ');
  if (v_snap->>'revision')::bigint <> 1 then
    raise exception 'TEST FAIL p4a: revision %, want 1', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'playlists') <> 1 then
    raise exception 'TEST FAIL p4b: expected one playlist';
  end if;
  select (p->>'id')::uuid, p->>'name', p->>'created_by', p->>'created_by_name'
    into v_p1, v_name, v_one_added, v_one_added_name
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    limit 1;
  if v_name <> 'Road trip' then
    raise exception 'TEST FAIL p4c: name not trimmed: %', v_name;
  end if;
  if v_one_added <> v_uid_a then
    raise exception 'TEST FAIL p4d: created_by %, want %', v_one_added, v_uid_a;
  end if;
  if v_one_added_name is null or v_one_added_name <> 'M12 Alice' then
    raise exception 'TEST FAIL p4e: created_by_name %', v_one_added_name;
  end if;
  if jsonb_array_length(v_snap->'playlists'->0->'tracks') <> 0 then
    raise exception 'TEST FAIL p4f: new playlist should be empty';
  end if;

  v_snap := public.create_playlist(v_room, 1, 'Night drive');
  if (v_snap->>'revision')::bigint <> 2 then
    raise exception 'TEST FAIL p5a: revision %, want 2', v_snap->>'revision';
  end if;
  select (p->>'id')::uuid into v_p2
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    where p->>'name' = 'Night drive';
  if v_p2 is null then
    raise exception 'TEST FAIL p5b: second playlist missing';
  end if;

  begin
    perform public.create_playlist(v_room, 2, 'road trip');
    raise exception 'TEST FAIL p6a: duplicate name accepted';
  exception when others then
    if sqlerrm not like '%duplicate_playlist_name%' then raise; end if;
  end;
  begin
    perform public.create_playlist(v_room, 1, 'Stale');
    raise exception 'TEST FAIL p6b: stale revision accepted';
  exception when others then
    if sqlerrm not like '%playlist_revision_conflict%' then raise; end if;
  end;
  v_snap := public.get_room_playlists(v_room);
  if (v_snap->>'revision')::bigint <> 2 then
    raise exception 'TEST FAIL p6c: failed mutations changed revision to %', v_snap->>'revision';
  end if;

  v_snap := public.add_playlist_track(v_room, 2, v_p1, 'sample', 'sample-tone-220');
  if (v_snap->>'revision')::bigint <> 3 then
    raise exception 'TEST FAIL p7a: revision %, want 3', v_snap->>'revision';
  end if;
  select pt->>'title', pt->>'duration_ms', pt->>'added_by', pt->>'added_by_name'
    into v_title, v_duration, v_one_added, v_one_added_name
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text
    limit 1;
  if v_title <> 'Deep tone (220 Hz)' or v_duration <> '120000' then
    raise exception 'TEST FAIL p7b: metadata snapshot title %, duration %', v_title, v_duration;
  end if;
  if v_one_added <> v_uid_a or v_one_added_name is null or v_one_added_name <> 'M12 Alice' then
    raise exception 'TEST FAIL p7c: added_by %, name %', v_one_added, v_one_added_name;
  end if;

  perform set_config('request.jwt.claim.sub', v_uid_b::text, true);
  v_snap := public.add_playlist_track(v_room, 3, v_p1, 'sample', 'sample-tone-660');
  if (v_snap->>'revision')::bigint <> 4 then
    raise exception 'TEST FAIL p8a: revision %, want 4', v_snap->>'revision';
  end if;
  select array_agg(pt->>'catalog_key' order by (pt->>'position')::integer),
         array_agg((pt->>'position')::integer order by (pt->>'position')::integer)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text;
  if v_tracks <> array['sample-tone-220', 'sample-tone-660'] or v_positions <> array[1, 2] then
    raise exception 'TEST FAIL p8b: tracks %, positions %', v_tracks, v_positions;
  end if;

  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  begin
    perform public.add_playlist_track(v_room, 4, v_p1, 'audius', 'sample-tone-220');
    raise exception 'TEST FAIL p9a: wrong provider accepted';
  exception when others then
    if sqlerrm not like '%invalid_track%' then raise; end if;
  end;
  begin
    perform public.add_playlist_track(v_room, 4, gen_random_uuid(), 'sample', 'sample-tone-220');
    raise exception 'TEST FAIL p9b: unknown playlist accepted';
  exception when others then
    if sqlerrm not like '%playlist_not_found%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_uid_d::text, true);
  select id into v_cross_room from public.create_room('M12 Cross Room');
  v_snap := public.create_playlist(v_cross_room, 0, 'Cross playlist');
  select (p->>'id')::uuid into v_cross_playlist
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    limit 1;
  perform set_config('request.jwt.claim.sub', v_uid_a::text, true);
  begin
    perform public.add_playlist_track(v_room, 4, v_cross_playlist, 'sample', 'sample-tone-220');
    raise exception 'TEST FAIL p10: cross-room playlist accepted';
  exception when others then
    if sqlerrm not like '%playlist_not_found%' then raise; end if;
  end;
  v_snap := public.get_room_playlists(v_room);
  if (v_snap->>'revision')::bigint <> 4 then
    raise exception 'TEST FAIL p10b: failed add changed revision to %', v_snap->>'revision';
  end if;

  select (pt->>'id')::uuid, pt->>'catalog_key'
    into v_t1, v_catalog
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text and pt->>'position' = '1';
  select (pt->>'id')::uuid into v_t2
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text and pt->>'position' = '2';
  v_snap := public.reorder_playlist_tracks(v_room, 4, v_p1, array[v_t2, v_t1]);
  if (v_snap->>'revision')::bigint <> 5 then
    raise exception 'TEST FAIL p11a: revision %, want 5', v_snap->>'revision';
  end if;
  select array_agg(pt->>'catalog_key' order by (pt->>'position')::integer),
         array_agg((pt->>'position')::integer order by (pt->>'position')::integer)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text;
  if v_tracks <> array['sample-tone-660', 'sample-tone-220'] or v_positions <> array[1, 2] then
    raise exception 'TEST FAIL p11b: tracks %, positions %', v_tracks, v_positions;
  end if;

  begin
    perform public.reorder_playlist_tracks(v_room, 5, v_p1, array[v_t2, v_t2]);
    raise exception 'TEST FAIL p12a: duplicate reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_playlist_tracks(v_room, 5, v_p1, array[v_t2]);
    raise exception 'TEST FAIL p12b: partial reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_playlist_tracks(v_room, 5, v_p1, array[v_t2, gen_random_uuid()]);
    raise exception 'TEST FAIL p12c: unknown id reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;
  begin
    perform public.reorder_playlist_tracks(v_room, 5, v_p1, null);
    raise exception 'TEST FAIL p12d: null reorder accepted';
  exception when others then
    if sqlerrm not like '%invalid_order%' then raise; end if;
  end;

  v_snap := public.remove_playlist_track(v_room, 5, v_p1, v_t1);
  if (v_snap->>'revision')::bigint <> 6 then
    raise exception 'TEST FAIL p13a: revision %, want 6', v_snap->>'revision';
  end if;
  select array_agg(pt->>'catalog_key' order by (pt->>'position')::integer),
         array_agg((pt->>'position')::integer order by (pt->>'position')::integer)
    into v_tracks, v_positions
    from jsonb_array_elements(v_snap->'playlists') as p(p)
    cross join lateral jsonb_array_elements(p->'tracks') as tr(pt)
    where p->>'id' = v_p1::text;
  if v_tracks <> array['sample-tone-660'] or v_positions <> array[1] then
    raise exception 'TEST FAIL p13b: tracks %, positions % after removal', v_tracks, v_positions;
  end if;
  begin
    perform public.remove_playlist_track(v_room, 6, v_p1, gen_random_uuid());
    raise exception 'TEST FAIL p13c: unknown track removed';
  exception when others then
    if sqlerrm not like '%playlist_track_not_found%' then raise; end if;
  end;

  v_snap := public.rename_playlist(v_room, 6, v_p1, 'Dream drive');
  if (v_snap->>'revision')::bigint <> 7 then
    raise exception 'TEST FAIL p14a: revision %, want 7', v_snap->>'revision';
  end if;
  select p->>'name' into v_name
    from jsonb_array_elements(v_snap->'playlists') as t(p)
    where p->>'id' = v_p1::text;
  if v_name <> 'Dream drive' then
    raise exception 'TEST FAIL p14b: renamed to %', v_name;
  end if;
  begin
    perform public.rename_playlist(v_room, 7, v_p1, 'night drive');
    raise exception 'TEST FAIL p14c: duplicate rename accepted';
  exception when others then
    if sqlerrm not like '%duplicate_playlist_name%' then raise; end if;
  end;
  begin
    perform public.rename_playlist(v_room, 7, v_p1, '   ');
    raise exception 'TEST FAIL p14d: empty rename accepted';
  exception when others then
    if sqlerrm not like '%invalid_playlist_name%' then raise; end if;
  end;

  v_snap := public.delete_playlist(v_room, 7, v_p2);
  if (v_snap->>'revision')::bigint <> 8 then
    raise exception 'TEST FAIL p15a: revision %, want 8', v_snap->>'revision';
  end if;
  if jsonb_array_length(v_snap->'playlists') <> 1 then
    raise exception 'TEST FAIL p15b: delete left % playlists', jsonb_array_length(v_snap->'playlists');
  end if;
  begin
    perform public.delete_playlist(v_room, 8, gen_random_uuid());
    raise exception 'TEST FAIL p15c: unknown playlist deleted';
  exception when others then
    if sqlerrm not like '%playlist_not_found%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_uid_d::text, true);
  update public.rooms set status = 'closed' where id = v_cross_room;
  begin
    perform public.create_playlist(v_cross_room, 0, 'Closed');
    raise exception 'TEST FAIL p16: closed room accepted a playlist';
  exception when others then
    if sqlerrm not like '%room_not_active%' then raise; end if;
  end;

  select id into v_cap_room from public.create_room('M12 Cap Room');
  for i in 1 .. 20 loop
    insert into public.playlists (room_id, name, created_by)
    values (v_cap_room, 'Cap ' || i, v_uid_d);
  end loop;
  begin
    perform public.create_playlist(v_cap_room, 0, 'Overflow');
    raise exception 'TEST FAIL p17a: playlist cap not enforced';
  exception when others then
    if sqlerrm not like '%playlist_limit_reached%' then raise; end if;
  end;

  select id into v_cap_playlist
    from public.playlists
    where room_id = v_cap_room
    order by name
    limit 1;
  for i in 1 .. 100 loop
    insert into public.playlist_tracks (
      playlist_id, room_id, position, provider, catalog_key, title, artist,
      duration_ms, artwork_url, added_by
    ) values (
      v_cap_playlist, v_cap_room, i, 'sample', 'sample-tone-440',
      'Middle tone (440 Hz)', null, 120000, null, v_uid_d
    );
  end loop;
  begin
    perform public.add_playlist_track(v_cap_room, 0, v_cap_playlist, 'sample', 'sample-tone-660');
    raise exception 'TEST FAIL p17b: track cap not enforced';
  exception when others then
    if sqlerrm not like '%playlist_track_limit_reached%' then raise; end if;
  end;

  if exists (select 1 from public.room_playlist_state where room_id = v_cap_room) then
    raise exception 'TEST FAIL p17c: failed cap checks left a revision row';
  end if;
end;
$$;

commit;
