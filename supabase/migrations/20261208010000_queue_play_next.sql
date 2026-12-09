create or replace function public.queue_snapshot(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  return (
    select jsonb_build_object(
      'revision', coalesce(q.revision, 0),
      'updated_by_name', ub.display_name,
      'updated_at', q.updated_at,
      'entries', coalesce(
        (
          select jsonb_agg(jsonb_build_object(
              'id', t.id,
              'position', t.position,
              'track_id', t.track_id,
              'added_by', t.added_by,
              'added_by_name', ab.display_name,
              'created_at', t.created_at
            ) order by t.position, t.created_at, t.id)
          from public.shared_tracks t
          left join public.profiles ab on ab.id = t.added_by
          where t.room_id = p_room_id
        ),
        '[]'::jsonb
      )
    )
    from (values (1)) as _seed(x)
    left join public.room_queue q on q.room_id = p_room_id
    left join public.profiles ub on ub.id = q.updated_by
  );
end;
$$;

create or replace function public.enqueue_track_next(
  p_room_id uuid,
  p_expected_revision bigint,
  p_track_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room_status text;
  v_row public.room_queue;
  v_count integer;
  v_current_track_id text;
  v_insert_after integer;
  v_next_position integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_a_member';
  end if;

  select status into v_room_status from public.rooms where id = p_room_id;
  if v_room_status is null or v_room_status <> 'active' then
    raise exception 'room_not_active';
  end if;

  if p_track_id is null or char_length(p_track_id) not between 1 and 200 then
    raise exception 'invalid_track';
  end if;
  if not exists (select 1 from public.tracks where catalog_key = p_track_id) then
    raise exception 'invalid_track';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 8812));

  select count(*) into v_count from public.shared_tracks where room_id = p_room_id;
  if v_count >= 50 then
    raise exception 'queue_full';
  end if;

  select * into v_row from public.room_queue where room_id = p_room_id for update;
  if v_row.room_id is null then
    if p_expected_revision <> 0 then
      raise exception 'queue_revision_conflict';
    end if;
    insert into public.room_queue (room_id, revision, updated_by)
    values (p_room_id, 1, v_uid);
  else
    if v_row.revision <> p_expected_revision then
      raise exception 'queue_revision_conflict';
    end if;
    update public.room_queue set revision = v_row.revision where room_id = p_room_id;
  end if;

  select track_id into v_current_track_id
    from public.room_playback
    where room_id = p_room_id;

  if v_current_track_id is not null then
    select min(position) into v_insert_after
      from public.shared_tracks
      where room_id = p_room_id and track_id = v_current_track_id;
  end if;

  if v_insert_after is null then
    update public.shared_tracks
      set position = position + 1
      where room_id = p_room_id;
    v_next_position := 1;
  else
    update public.shared_tracks
      set position = position + 1
      where room_id = p_room_id and position > v_insert_after;
    v_next_position := v_insert_after + 1;
  end if;

  insert into public.shared_tracks (room_id, track_id, added_by, position)
  values (p_room_id, p_track_id, v_uid, v_next_position);

  return public.queue_snapshot(p_room_id);
end;
$$;

revoke all on function public.queue_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.enqueue_track_next(uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.enqueue_track_next(uuid, bigint, text) to authenticated;
