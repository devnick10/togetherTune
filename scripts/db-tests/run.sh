#!/usr/bin/env bash
# Milestone 5 database tests: boot a throwaway Postgres 16 container, apply the
# auth stub + all migrations, run SQL assertions plus RLS checks, then tear down.
#
# Requires Docker. Idempotent; any prior container with the same name is removed.

set -euo pipefail

DB_NAME="tt_pg_m5"
DB_PORT="54329"
POSTGRES_PASSWORD="postgres"
DB_USER="postgres"
DATABASE="togethertune"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
MIGRATIONS_DIR="$REPO_DIR/supabase/migrations"

MIGRATION_COUNT="$(ls "$MIGRATIONS_DIR"/*.sql | wc -l | tr -d ' ')"
if [ "$MIGRATION_COUNT" -lt 3 ]; then
  echo "Expected at least 3 migrations, found $MIGRATION_COUNT" >&2
  exit 1
fi

failures=0
fail() {
  echo "  FAIL: $1"
  failures=$((failures + 1))
}
ok() {
  echo "  ok: $1"
}

psql_run() {
  docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 "$@"
}

psql_query() {
  docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt "$@"
}

docker rm -f "$DB_NAME" >/dev/null 2>&1 || true

echo "Starting Postgres 16 container '$DB_NAME' on port $DB_PORT..."
docker run -d \
  --name "$DB_NAME" \
  -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" \
  -e POSTGRES_DB="$DATABASE" \
  -p "$DB_PORT":5432 \
  postgres:16-alpine >/dev/null

cleanup() {
  docker rm -f "$DB_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

ready=0
for _ in $(seq 1 60); do
  if docker exec "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -c "select 1" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "Database did not become ready in time" >&2
  exit 1
fi

echo "Applying auth stub..."
psql_run -f - < "$SCRIPT_DIR/00-auth-stub.sql" >/dev/null

echo "Applying migrations..."
for migration in "$MIGRATIONS_DIR"/*.sql; do
  echo "  $(basename "$migration")"
  psql_run -f - < "$migration" >/dev/null
done

# Milestone 8 makes table/function privileges explicit inside the migrations, so
# the harness no longer applies Supabase-style blanket grants. This also lets the
# privilege checks below assert that `anon` has no access at all.

echo "Running invite SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/05-invites.sql"

echo "Running playback SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/10-playback.sql"

echo "Running queue SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/20-queue.sql"

echo "Running playlist SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/25-playlists.sql"

echo "Running Audius reference SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/28-audius.sql"

echo "Running social SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/30-social.sql"

echo "Running room social SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/35-room-social.sql"

echo "Running security SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/40-security.sql"

ALICE="00000000-0000-0000-0000-000000000001"
BOB="00000000-0000-0000-0000-000000000002"
CAROL="00000000-0000-0000-0000-000000000003"
DAVE="00000000-0000-0000-0000-000000000004"
ERIN="00000000-0000-0000-0000-000000000005"
FRANK="00000000-0000-0000-0000-000000000006"
M12_ALICE="00000000-0000-0000-0000-00000000a001"
M12_BOB="00000000-0000-0000-0000-00000000a002"
M12_CAROL="00000000-0000-0000-0000-00000000a003"
M12_OWNER="00000000-0000-0000-0000-00000000a004"
M14_ALICE="00000000-0000-0000-0000-00000000b001"
M14_BOB="00000000-0000-0000-0000-00000000b002"
M14_CAROL="00000000-0000-0000-0000-00000000b003"

echo "Checking RLS row visibility..."
m5_room="$(psql_query <<SQL
select id::text from public.rooms where name = 'M5 Sync Room' limit 1;
SQL
)"
alice_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select count(*) from public.room_playback where room_id = '$m5_room';
SQL
)"
if [ "$alice_rows" = "1" ]; then ok "member sees their room's playback row"; else fail "member row visibility (got '$alice_rows')"; fi

carol_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select count(*) from public.room_playback where room_id = '$m5_room';
SQL
)"
if [ "$carol_rows" = "0" ]; then ok "non-member sees no playback rows"; else fail "non-member row visibility (got '$carol_rows')"; fi

echo "Checking direct writes are blocked by RLS..."
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
insert into public.room_playback (room_id) values ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
SQL
then
  fail "non-member direct insert allowed"
else
  ok "non-member direct insert denied"
fi

echo "Checking concurrent writes serialize on the advisory lock..."
race_room="$(psql_query <<SQL
set request.jwt.claim.sub = '$ALICE';
select id::text from public.create_room('Race Room');
SQL
)"
out_a="$(mktemp)"
out_b="$(mktemp)"
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_a" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.update_room_playback('$race_room', 0, 'playing', 'sample-tone-660', 0, false);
SQL
pid_a=$!
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_b" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.update_room_playback('$race_room', 0, 'playing', 'sample-tone-660', 0, false);
SQL
pid_b=$!
set +e
wait "$pid_a"
rc_a=$?
wait "$pid_b"
rc_b=$?
set -e
rm -f "$out_a" "$out_b"

successes=0
conflicts=0
for rc in "$rc_a" "$rc_b"; do
  if [ "$rc" -eq 0 ]; then successes=$((successes + 1)); fi
  if [ "$rc" -ne 0 ]; then conflicts=$((conflicts + 1)); fi
done
race_rev="$(psql_query <<SQL
select revision from public.room_playback where room_id = '$race_room';
SQL
)"
race_rev="$(printf '%s' "$race_rev" | tr -d '[:space:]' || true)"
if [ "$successes" -eq 1 ] && [ "$conflicts" -eq 1 ] && [ "$race_rev" = "1" ]; then
  ok "two concurrent baseline writes yield exactly one revision bump and one conflict"
else
  fail "concurrency (rcs=$rc_a,$rc_b rev=$race_rev)"
fi

echo "Checking queue RLS row visibility..."
alice_queue_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select count(*) from public.shared_tracks;
SQL
)"
if [ "$alice_queue_rows" -gt 0 ] 2>/dev/null; then ok "member sees their rooms' queue entries"; else fail "member queue row visibility (got '$alice_queue_rows')"; fi

carol_queue_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select count(*) from public.shared_tracks;
SQL
)"
if [ "$carol_queue_rows" = "0" ]; then ok "non-member sees no queue entries"; else fail "non-member queue row visibility (got '$carol_queue_rows')"; fi

carol_queue_rev_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select count(*) from public.room_queue;
SQL
)"
if [ "$carol_queue_rev_rows" = "0" ]; then ok "non-member sees no queue revisions"; else fail "non-member queue revision visibility (got '$carol_queue_rev_rows')"; fi

echo "Checking direct queue writes are blocked by RLS..."
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
insert into public.shared_tracks (room_id, track_id, added_by, position)
values ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'sample-tone-440', '$CAROL', 1);
SQL
then
  fail "non-member direct queue insert allowed"
else
  ok "non-member direct queue insert denied"
fi

echo "Checking concurrent queue enqueues serialize on the advisory lock..."
queue_room="$(psql_query <<SQL
set request.jwt.claim.sub = '$ALICE';
select id::text from public.create_room('Race Queue Room');
SQL
)"
out_q_a="$(mktemp)"
out_q_b="$(mktemp)"
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_q_a" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.enqueue_track('$queue_room', 0, 'sample-tone-220');
SQL
pid_q_a=$!
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_q_b" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.enqueue_track('$queue_room', 0, 'sample-tone-220');
SQL
pid_q_b=$!
set +e
wait "$pid_q_a"
rc_q_a=$?
wait "$pid_q_b"
rc_q_b=$?
set -e
rm -f "$out_q_a" "$out_q_b"

q_successes=0
q_conflicts=0
for rc in "$rc_q_a" "$rc_q_b"; do
  if [ "$rc" -eq 0 ]; then q_successes=$((q_successes + 1)); fi
  if [ "$rc" -ne 0 ]; then q_conflicts=$((q_conflicts + 1)); fi
done
q_count="$(psql_query <<SQL
select count(*) from public.shared_tracks where room_id = '$queue_room';
SQL
)"
q_rev="$(psql_query <<SQL
select revision from public.room_queue where room_id = '$queue_room';
SQL
)"
q_count="$(printf '%s' "$q_count" | tr -d '[:space:]' || true)"
q_rev="$(printf '%s' "$q_rev" | tr -d '[:space:]' || true)"
q_pos="$(psql_query <<SQL
select position from public.shared_tracks where room_id = '$queue_room';
SQL
)"
q_pos="$(printf '%s' "$q_pos" | tr -d '[:space:]' || true)"
if [ "$q_successes" -eq 1 ] && [ "$q_conflicts" -eq 1 ] && [ "$q_count" = "1" ] && [ "$q_rev" = "1" ] && [ "$q_pos" = "1" ]; then
  ok "two concurrent baseline enqueues yield exactly one appended entry and one conflict"
else
  fail "queue concurrency (rcs=$rc_q_a,$rc_q_b count=$q_count rev=$q_rev pos=$q_pos)"
fi

echo "Checking playlist RLS row visibility..."
m12_room="$(psql_query <<SQL
select id::text from public.rooms where name = 'M12 Playlist Room' limit 1;
SQL
)"
alice_playlist_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_ALICE';
select count(*) from public.playlists where room_id = '$m12_room';
SQL
)"
if [ "$alice_playlist_rows" = "1" ]; then ok "member sees their room playlists"; else fail "member playlist visibility (got '$alice_playlist_rows')"; fi

alice_playlist_track_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_ALICE';
select count(*) from public.playlist_tracks where room_id = '$m12_room';
SQL
)"
if [ "$alice_playlist_track_rows" = "1" ]; then ok "member sees their room playlist tracks"; else fail "member playlist track visibility (got '$alice_playlist_track_rows')"; fi

alice_playlist_state_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_ALICE';
select count(*) from public.room_playlist_state where room_id = '$m12_room';
SQL
)"
if [ "$alice_playlist_state_rows" = "1" ]; then ok "member sees their room playlist revision"; else fail "member playlist revision visibility (got '$alice_playlist_state_rows')"; fi

carol_playlist_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_CAROL';
select count(*) from public.playlists where room_id = '$m12_room';
SQL
)"
if [ "$carol_playlist_rows" = "0" ]; then ok "non-member sees no playlists"; else fail "non-member playlist visibility (got '$carol_playlist_rows')"; fi

carol_playlist_track_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_CAROL';
select count(*) from public.playlist_tracks where room_id = '$m12_room';
SQL
)"
if [ "$carol_playlist_track_rows" = "0" ]; then ok "non-member sees no playlist tracks"; else fail "non-member playlist track visibility (got '$carol_playlist_track_rows')"; fi

carol_playlist_state_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_CAROL';
select count(*) from public.room_playlist_state where room_id = '$m12_room';
SQL
)"
if [ "$carol_playlist_state_rows" = "0" ]; then ok "non-member sees no playlist revisions"; else fail "non-member playlist revision visibility (got '$carol_playlist_state_rows')"; fi

echo "Checking direct playlist writes are blocked by RLS..."
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M12_ALICE';
insert into public.playlists (room_id, name, created_by)
values ('$m12_room', 'Direct write', '$M12_ALICE');
SQL
then
  fail "direct playlist insert allowed"
else
  ok "direct playlist insert denied"
fi

echo "Checking concurrent playlist mutations serialize on the advisory lock..."
m12_race_room="$(psql_query <<SQL
set request.jwt.claim.sub = '$M12_OWNER';
select id::text from public.create_room('M12 Race Playlist Room');
SQL
)"
m12_race_room="$(printf '%s' "$m12_race_room" | tr -d '[:space:]' || true)"
m12_race_playlist="$(psql_query <<SQL
set request.jwt.claim.sub = '$M12_OWNER';
select public.create_playlist('$m12_race_room', 0, 'Race list')->'playlists'->0->>'id';
SQL
)"
m12_race_playlist="$(printf '%s' "$m12_race_playlist" | tr -d '[:space:]' || true)"
out_p_a="$(mktemp)"
out_p_b="$(mktemp)"
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_p_a" 2>&1 <<SQL &
set request.jwt.claim.sub = '$M12_OWNER';
select public.add_playlist_track('$m12_race_room', 1, '$m12_race_playlist', 'sample', 'sample-tone-220');
SQL
pid_p_a=$!
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_p_b" 2>&1 <<SQL &
set request.jwt.claim.sub = '$M12_OWNER';
select public.add_playlist_track('$m12_race_room', 1, '$m12_race_playlist', 'sample', 'sample-tone-220');
SQL
pid_p_b=$!
set +e
wait "$pid_p_a"
rc_p_a=$?
wait "$pid_p_b"
rc_p_b=$?
set -e
rm -f "$out_p_a" "$out_p_b"

p_successes=0
p_conflicts=0
for rc in "$rc_p_a" "$rc_p_b"; do
  if [ "$rc" -eq 0 ]; then p_successes=$((p_successes + 1)); fi
  if [ "$rc" -ne 0 ]; then p_conflicts=$((p_conflicts + 1)); fi
done
p_count="$(psql_query <<SQL
select count(*) from public.playlist_tracks where playlist_id = '$m12_race_playlist';
SQL
)"
p_rev="$(psql_query <<SQL
select revision from public.room_playlist_state where room_id = '$m12_race_room';
SQL
)"
p_pos="$(psql_query <<SQL
select position from public.playlist_tracks where playlist_id = '$m12_race_playlist';
SQL
)"
p_count="$(printf '%s' "$p_count" | tr -d '[:space:]' || true)"
p_rev="$(printf '%s' "$p_rev" | tr -d '[:space:]' || true)"
p_pos="$(printf '%s' "$p_pos" | tr -d '[:space:]' || true)"
if [ "$p_successes" -eq 1 ] && [ "$p_conflicts" -eq 1 ] && [ "$p_count" = "1" ] && [ "$p_rev" = "2" ] && [ "$p_pos" = "1" ]; then
  ok "two concurrent playlist adds yield exactly one entry and one conflict"
else
  fail "playlist concurrency (rcs=$rc_p_a,$rc_p_b count=$p_count rev=$p_rev pos=$p_pos)"
fi

echo "Checking room feed and reaction RLS row visibility..."
m14_room="$(psql_query <<SQL
select id::text from public.rooms where name = 'M14 Social Room' limit 1;
SQL
)"
alice_feed_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_ALICE';
select count(*) from public.room_feed_items where room_id = '$m14_room';
SQL
)"
if [ "$alice_feed_rows" -gt 0 ] 2>/dev/null; then ok "member sees their room feed"; else fail "member feed visibility (got '$alice_feed_rows')"; fi

bob_feed_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_BOB';
select count(*) from public.room_feed_items where room_id = '$m14_room';
SQL
)"
if [ "$bob_feed_rows" -gt 0 ] 2>/dev/null; then ok "second member sees their room feed"; else fail "second member feed visibility (got '$bob_feed_rows')"; fi

carol_feed_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_CAROL';
select count(*) from public.room_feed_items where room_id = '$m14_room';
SQL
)"
if [ "$carol_feed_rows" = "0" ]; then ok "non-member sees no room feed"; else fail "non-member feed visibility (got '$carol_feed_rows')"; fi

alice_reaction_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_ALICE';
select count(*) from public.room_song_reactions where room_id = '$m14_room';
SQL
)"
if [ "$alice_reaction_rows" -gt 0 ] 2>/dev/null; then ok "member sees their room reactions"; else fail "member reaction visibility (got '$alice_reaction_rows')"; fi

carol_reaction_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_CAROL';
select count(*) from public.room_song_reactions where room_id = '$m14_room';
SQL
)"
if [ "$carol_reaction_rows" = "0" ]; then ok "non-member sees no room reactions"; else fail "non-member reaction visibility (got '$carol_reaction_rows')"; fi

echo "Checking direct room feed and reaction writes are blocked by RLS..."
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_ALICE';
insert into public.room_feed_items (room_id, kind, actor_id, body)
values ('$m14_room', 'message', '$M14_ALICE', 'direct write');
SQL
then
  fail "direct room feed insert allowed"
else
  ok "direct room feed insert denied"
fi

if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$M14_ALICE';
insert into public.room_song_reactions (room_id, track_id, user_id, reaction)
values ('$m14_room', 'sample-tone-440', '$M14_ALICE', 'like');
SQL
then
  fail "direct room reaction insert allowed"
else
  ok "direct room reaction insert denied"
fi

echo "Checking friendship RLS row visibility..."
friendship_id="$(psql_query <<SQL
select id::text from public.friendships
where requester_id = '$ALICE' or addressee_id = '$ALICE'
limit 1;
SQL
)"
alice_friendship_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select count(*) from public.friendships where id = '$friendship_id';
SQL
)"
if [ "$alice_friendship_rows" = "1" ]; then ok "participant sees their friendship"; else fail "participant friendship visibility (got '$alice_friendship_rows')"; fi

bob_friendship_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$BOB';
select count(*) from public.friendships where id = '$friendship_id';
SQL
)"
if [ "$bob_friendship_rows" = "0" ]; then ok "non-participant sees no friendship"; else fail "non-participant friendship visibility (got '$bob_friendship_rows')"; fi

echo "Checking notification RLS row visibility..."
notification_id="$(psql_query <<SQL
select id::text from public.notifications
where user_id = '$DAVE' and type = 'friend_accepted'
limit 1;
SQL
)"
dave_notification_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$DAVE';
select count(*) from public.notifications where id = '$notification_id';
SQL
)"
if [ "$dave_notification_rows" = "1" ]; then ok "recipient sees their notification"; else fail "recipient notification visibility (got '$dave_notification_rows')"; fi

erin_notification_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ERIN';
select count(*) from public.notifications where id = '$notification_id';
SQL
)"
if [ "$erin_notification_rows" = "0" ]; then ok "non-recipient sees no notification"; else fail "non-recipient notification visibility (got '$erin_notification_rows')"; fi

echo "Checking listening-history RLS row visibility..."
m7_room="$(psql_query <<SQL
select id::text from public.rooms where name = 'M7 Sync Room' limit 1;
SQL
)"
dave_history_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$DAVE';
select count(*) from public.listening_history where room_id = '$m7_room';
SQL
)"
if [ "$dave_history_rows" -gt 0 ] 2>/dev/null; then ok "owner sees their listening history"; else fail "owner history visibility (got '$dave_history_rows')"; fi

frank_history_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$FRANK';
select count(*) from public.listening_history where room_id = '$m7_room';
SQL
)"
if [ "$frank_history_rows" = "0" ]; then ok "non-member sees no listening history"; else fail "non-member history visibility (got '$frank_history_rows')"; fi

echo "Checking direct social writes are blocked by RLS..."
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
insert into public.friendships (requester_id, addressee_id, status)
values ('$ALICE', '$ERIN', 'pending');
SQL
then
  fail "direct friendship insert allowed"
else
  ok "direct friendship insert denied"
fi

if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
insert into public.notifications (user_id, type, actor_id) values ('$ALICE', 'friend_request', '$BOB');
SQL
then
  fail "direct notification insert allowed"
else
  ok "direct notification insert denied"
fi

if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$DAVE';
insert into public.listening_history (user_id, room_id, track_id)
values ('$DAVE', '$m7_room', 'sample-tone-440');
SQL
then
  fail "direct listening-history insert allowed"
else
  ok "direct listening-history insert denied"
fi

if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select public.notify_user('$ALICE'::uuid, 'friend_request', '$BOB'::uuid, '{}'::jsonb);
SQL
then
  fail "notify_user callable by authenticated role"
else
  ok "notify_user is not directly callable"
fi

echo "Checking opposite-direction friend requests serialize on the pair lock..."
out_fr_a="$(mktemp)"
out_fr_b="$(mktemp)"
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_fr_a" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.request_friend('$ERIN');
SQL
pid_fr_a=$!
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_fr_b" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ERIN';
select public.request_friend('$ALICE');
SQL
pid_fr_b=$!
set +e
wait "$pid_fr_a"
rc_fr_a=$?
wait "$pid_fr_b"
rc_fr_b=$?
set -e
rm -f "$out_fr_a" "$out_fr_b"

fr_successes=0
fr_conflicts=0
for rc in "$rc_fr_a" "$rc_fr_b"; do
  if [ "$rc" -eq 0 ]; then fr_successes=$((fr_successes + 1)); fi
  if [ "$rc" -ne 0 ]; then fr_conflicts=$((fr_conflicts + 1)); fi
done
fr_pair_rows="$(psql_query <<SQL
select count(*) from public.friendships
where least(requester_id, addressee_id) = least('$ALICE'::uuid, '$ERIN'::uuid)
  and greatest(requester_id, addressee_id) = greatest('$ALICE'::uuid, '$ERIN'::uuid);
SQL
)"
fr_pair_rows="$(printf '%s' "$fr_pair_rows" | tr -d '[:space:]' || true)"
if [ "$fr_successes" -eq 1 ] && [ "$fr_conflicts" -eq 1 ] && [ "$fr_pair_rows" = "1" ]; then
  ok "simultaneous opposite-direction requests yield one relationship and one rejection"
else
  fail "friend-request race (rcs=$rc_fr_a,$rc_fr_b rows=$fr_pair_rows)"
fi

echo "Checking playback races cannot double-open a listening session..."
m7_race_room="$(psql_query <<SQL
set request.jwt.claim.sub = '$ALICE';
select id::text from public.create_room('M7 Race Room');
SQL
)"
out_h_a="$(mktemp)"
out_h_b="$(mktemp)"
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_h_a" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.update_room_playback('$m7_race_room', 0, 'playing', 'sample-tone-440', 0, false);
SQL
pid_h_a=$!
docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >"$out_h_b" 2>&1 <<SQL &
set request.jwt.claim.sub = '$ALICE';
select public.update_room_playback('$m7_race_room', 0, 'playing', 'sample-tone-440', 0, false);
SQL
pid_h_b=$!
set +e
wait "$pid_h_a"
rc_h_a=$?
wait "$pid_h_b"
rc_h_b=$?
set -e
rm -f "$out_h_a" "$out_h_b"

h_successes=0
h_conflicts=0
for rc in "$rc_h_a" "$rc_h_b"; do
  if [ "$rc" -eq 0 ]; then h_successes=$((h_successes + 1)); fi
  if [ "$rc" -ne 0 ]; then h_conflicts=$((h_conflicts + 1)); fi
done
h_open_rows="$(psql_query <<SQL
select count(*) from public.listening_history
where room_id = '$m7_race_room' and ended_at is null;
SQL
)"
h_open_rows="$(printf '%s' "$h_open_rows" | tr -d '[:space:]' || true)"
if [ "$h_successes" -eq 1 ] && [ "$h_conflicts" -eq 1 ] && [ "$h_open_rows" = "1" ]; then
  ok "concurrent plays open exactly one session"
else
  fail "listening-history race (rcs=$rc_h_a,$rc_h_b open=$h_open_rows)"
fi

echo "Checking API-role privileges..."

# anon must not be able to execute client RPCs.
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role anon;
select public.list_my_rooms();
SQL
then
  fail "anon can execute list_my_rooms"
else
  ok "anon cannot execute client RPCs"
fi

# anon must not be able to read any application table.
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role anon;
select count(*) from public.rooms;
SQL
then
  fail "anon can read rooms"
else
  ok "anon cannot read application tables"
fi

# authenticated can execute a client RPC.
authed_rooms="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select count(*) from public.list_my_rooms();
SQL
)"
if [ "$authed_rooms" -ge 0 ] 2>/dev/null; then ok "authenticated can execute client RPCs"; else fail "authenticated client RPC (got '$authed_rooms')"; fi

# authenticated must not reach internal helpers or the rate-limit store.
for internal in \
  "select public.check_rate_limit('x', 1, 60);" \
  "select public.queue_snapshot('00000000-0000-0000-0000-000000000000'::uuid);" \
  "select public.playlist_snapshot('00000000-0000-0000-0000-000000000000'::uuid);" \
  "select public.begin_playlist_mutation('00000000-0000-0000-0000-000000000000'::uuid, 0);" \
  "select public.friendship_pair_key('$ALICE'::uuid, '$BOB'::uuid);" \
  "select public.realtime_topic_room_id('queue:$m5_room');" \
  "select public.realtime_topic_room_id('chat:$m14_room');" \
  "select public.prune_room_feed('$m14_room'::uuid);" \
  "select public.record_room_activity('$m14_room'::uuid, 'queue_updated', '$M14_ALICE'::uuid, null);" \
  "select public.room_track_is_reactable('$m14_room'::uuid, 'sample-tone-440');" \
  "select count(*) from public.rate_limit_events;" \
  "select count(*) from public.room_invites;"
do
  if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
$internal
SQL
  then
    fail "authenticated can run: $internal"
  else
    ok "authenticated blocked from: $internal"
  fi
done

# Direct room UPDATE is no longer possible for anyone (RPC-only).
if docker exec -i "$DB_NAME" psql -U "$DB_USER" -d "$DATABASE" -v ON_ERROR_STOP=1 -qAt >/dev/null 2>&1 <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
update public.rooms set name = 'Tampered' where id = '$m5_room';
SQL
then
  fail "direct rooms UPDATE allowed"
else
  ok "direct rooms UPDATE denied"
fi

echo "Checking Realtime topic authorization helpers..."
alice_topic="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select public.is_room_topic_member('presence:room:$m5_room')
   and public.is_room_topic_member('playback:$m5_room')
   and public.is_room_topic_member('queue:$m5_room')
   and public.is_room_topic_member('playlists:$m5_room')
   and public.is_room_topic_member('chat:$m5_room');
SQL
)"
if [ "$alice_topic" = "t" ]; then ok "member is authorized for their room topics"; else fail "member topic auth (got '$alice_topic')"; fi

carol_topic="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select public.is_room_topic_member('presence:room:$m5_room');
SQL
)"
if [ "$carol_topic" = "f" ]; then ok "non-member is denied room topics"; else fail "non-member topic (got '$carol_topic')"; fi

carol_chat_topic="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select public.is_room_topic_member('chat:$m5_room');
SQL
)"
if [ "$carol_chat_topic" = "f" ]; then ok "non-member is denied chat topics"; else fail "non-member chat topic (got '$carol_chat_topic')"; fi

bad_topic="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select public.is_room_topic_member('presence:room:not-a-uuid');
SQL
)"
if [ "$bad_topic" = "f" ]; then ok "malformed room topics are denied"; else fail "malformed topic (got '$bad_topic')"; fi

social_own="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select public.is_own_social_topic('social:user:$ALICE');
SQL
)"
if [ "$social_own" = "t" ]; then ok "users may read their own social topic"; else fail "own social topic (got '$social_own')"; fi

social_other="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select public.is_own_social_topic('social:user:$BOB');
SQL
)"
if [ "$social_other" = "f" ]; then ok "users may not read another user's social topic"; else fail "other social topic (got '$social_other')"; fi

parsed_topic="$(psql_query <<SQL
select public.realtime_topic_room_id('playback:$m5_room')::text;
SQL
)"
if [ "$parsed_topic" = "$m5_room" ]; then ok "room topics parse to the room id"; else fail "topic parse (got '$parsed_topic' want '$m5_room')"; fi

parsed_chat_topic="$(psql_query <<SQL
select public.realtime_topic_room_id('chat:$m5_room')::text;
SQL
)"
if [ "$parsed_chat_topic" = "$m5_room" ]; then ok "chat topics parse to the room id"; else fail "chat topic parse (got '$parsed_chat_topic' want '$m5_room')"; fi

if [ "$failures" -eq 0 ]; then
  echo "All playback, queue, social, and security DB tests passed."
else
  echo "$failures check(s) failed." >&2
  exit 1
fi