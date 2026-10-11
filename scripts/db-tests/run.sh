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
  if docker exec "$DB_NAME" pg_isready -U "$DB_USER" >/dev/null 2>&1; then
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

echo "Granting read access to API roles (mirrors Supabase default privileges)..."
psql_query >/dev/null <<'SQL'
grant select on all tables in schema public to anon, authenticated;
SQL

echo "Running playback SQL assertions..."
psql_run -f - < "$SCRIPT_DIR/10-playback.sql"

ALICE="00000000-0000-0000-0000-000000000001"
CAROL="00000000-0000-0000-0000-000000000003"

echo "Checking RLS row visibility..."
alice_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$ALICE';
select count(*) from public.room_playback;
SQL
)"
if [ "$alice_rows" = "1" ]; then ok "member sees their room's playback row"; else fail "member row visibility (got '$alice_rows')"; fi

carol_rows="$(psql_query <<SQL
set role authenticated;
set request.jwt.claim.sub = '$CAROL';
select count(*) from public.room_playback;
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

if [ "$failures" -eq 0 ]; then
  echo "All playback DB tests passed."
else
  echo "$failures check(s) failed." >&2
  exit 1
fi