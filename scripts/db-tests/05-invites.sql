-- Milestone 3 regression coverage for create_invite/redeem_invite.
-- Run via scripts/db-tests/run.sh, after the migrations.
--
-- These blocks run as the superuser; they verify the invitation RPCs work end to
-- end (especially that pgcrypto resolves under `set search_path = ''`) and that
-- their error contract is intact.

\set ON_ERROR_STOP on

begin;

set request.jwt.claim.sub = '';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'alice@test'),
  ('00000000-0000-0000-0000-000000000002', 'bob@test'),
  ('00000000-0000-0000-0000-000000000003', 'carol@test')
on conflict (id) do nothing;

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-000000000001';
  v_b uuid := '00000000-0000-0000-0000-000000000002';
  v_c uuid := '00000000-0000-0000-0000-000000000003';
  v_room uuid;
  v_token text;
  v_hash text;
  v_ret uuid;
  v_count bigint;
begin
  -- i1: anonymous invite creation is denied.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.create_invite('ffffffff-ffff-ffff-ffff-ffffffffffff');
    raise exception 'TEST FAIL i1: anonymous create_invite allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  -- i2: the owner can mint an invite and only its hash is stored.
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select id into v_room from public.create_room('Invite Room');
  v_token := public.create_invite(v_room);
  if v_token is null or v_token !~ '^[0-9a-f]{36}$' then
    raise exception 'TEST FAIL i2: unexpected token %', v_token;
  end if;
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  select count(*) into v_count from public.room_invites
    where room_id = v_room and invite_code_hash = v_hash and invite_code_hash <> v_token;
  if v_count <> 1 then
    raise exception 'TEST FAIL i2: token hash not stored as expected';
  end if;

  -- i3: a non-owner cannot mint an invite.
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.create_invite(v_room);
    raise exception 'TEST FAIL i3: non-owner create_invite allowed';
  exception when others then
    if sqlerrm not like '%not_owner%' then raise; end if;
  end;

  -- i4/i5/i6: redemption guards.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.redeem_invite(v_token);
    raise exception 'TEST FAIL i4: anonymous redeem_invite allowed';
  exception when others then
    if sqlerrm not like '%not_authenticated%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.redeem_invite('not-a-real-invite-token');
    raise exception 'TEST FAIL i5: unknown token accepted';
  exception when others then
    if sqlerrm not like '%invalid_token%' then raise; end if;
  end;
  begin
    perform public.redeem_invite('short');
    raise exception 'TEST FAIL i6: short token accepted';
  exception when others then
    if sqlerrm not like '%invalid_token%' then raise; end if;
  end;

  -- i7: a valid token joins the redeemer (case-insensitively hashed, trimmed).
  v_ret := public.redeem_invite('  ' || v_token || '  ');
  if v_ret is distinct from v_room then
    raise exception 'TEST FAIL i7: redeem returned % want %', v_ret, v_room;
  end if;
  select count(*) into v_count from public.room_members
    where room_id = v_room and user_id = v_b and role = 'member' and left_at is null;
  if v_count <> 1 then
    raise exception 'TEST FAIL i7: membership not created';
  end if;

  -- i7b: a used invite cannot be redeemed again.
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.redeem_invite(v_token);
    raise exception 'TEST FAIL i7b: used invite accepted';
  exception when others then
    if sqlerrm not like '%invite_used%' then raise; end if;
  end;

  -- i11: an expired invite is rejected.
  insert into public.room_invites (room_id, invited_by, invite_code_hash, expires_at)
  values (
    v_room,
    v_a,
    encode(extensions.digest('expired-invite-token', 'sha256'), 'hex'),
    now() - interval '1 hour'
  );
  begin
    perform public.redeem_invite('expired-invite-token');
    raise exception 'TEST FAIL i11: expired invite accepted';
  exception when others then
    if sqlerrm not like '%invite_expired%' then raise; end if;
  end;

  -- i12: a revoked invite is rejected.
  insert into public.room_invites (room_id, invited_by, invite_code_hash, expires_at, revoked_at)
  values (
    v_room,
    v_a,
    encode(extensions.digest('revoked-invite-token', 'sha256'), 'hex'),
    now() + interval '1 hour',
    now()
  );
  begin
    perform public.redeem_invite('revoked-invite-token');
    raise exception 'TEST FAIL i12: revoked invite accepted';
  exception when others then
    if sqlerrm not like '%invite_revoked%' then raise; end if;
  end;

  -- i3b: an existing member who is not the owner still cannot mint an invite.
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.create_invite(v_room);
    raise exception 'TEST FAIL i3b: member create_invite allowed';
  exception when others then
    if sqlerrm not like '%not_owner%' then raise; end if;
  end;

  -- i9/i10: a full room rejects a fresh invite, and existing members are told
  -- they already belong before the cap is considered.
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  v_token := public.create_invite(v_room);
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.redeem_invite(v_token);
    raise exception 'TEST FAIL i9: full room accepted a new member';
  exception when others then
    if sqlerrm not like '%room_full%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  begin
    perform public.redeem_invite(v_token);
    raise exception 'TEST FAIL i10: existing member redeemed again';
  exception when others then
    if sqlerrm not like '%already_member%' then raise; end if;
  end;

  -- i12b: once the owner leaves, the room is closed and ownership is released,
  -- so the former owner can no longer mint invites.
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  select id into v_room from public.create_room('Invite Closed Room');
  perform public.leave_room(v_room);
  begin
    perform public.create_invite(v_room);
    raise exception 'TEST FAIL i12b: create_invite on closed room allowed';
  exception when others then
    if sqlerrm not like '%not_owner%' then raise; end if;
  end;

  -- i12c: even a seeded invite cannot resurrect a closed room.
  insert into public.room_invites (room_id, invited_by, invite_code_hash, expires_at)
  values (
    v_room,
    v_a,
    encode(extensions.digest('closed-invite-token', 'sha256'), 'hex'),
    now() + interval '1 hour'
  );
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.redeem_invite('closed-invite-token');
    raise exception 'TEST FAIL i12c: invite for closed room accepted';
  exception when others then
    if sqlerrm not like '%room_not_active%' then raise; end if;
  end;
end;
$$;

commit;
