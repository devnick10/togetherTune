# Supabase

TogetherTune uses Supabase for authentication, PostgreSQL, and Realtime.

## Local development

The Supabase CLI is the supported way to run and migrate the database locally.
It requires Docker.

```sh
supabase init          # creates config.toml (already-created files are kept)
supabase start         # starts local Postgres, Auth, and Realtime
supabase db reset      # applies migrations in supabase/migrations and seed.sql
```

`supabase start` prints the local API URL and anon key. Put them in `.env`:

```sh
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<local anon key>
```

## Migrations

Migrations live in `supabase/migrations` and are applied in filename order.

- `20261012000000_create_profiles.sql` creates `public.profiles`, enables Row
  Level Security, and installs a trigger that creates a profile whenever a new
  `auth.users` row is inserted.

Apply migrations to a linked hosted project (current CLI versions default to the
local database, so pass `--remote`):

```sh
pnpm dlx supabase@latest link --project-ref <project-ref>
pnpm dlx supabase@latest db push --dry-run --remote
pnpm dlx supabase@latest db push --remote
```

See `docs/deployment.md` for the safe production sequence: preflight, manual
backup, apply, verification, and rollback guidance.

Never edit an already-applied migration; add a new one instead.

## Email confirmation

By default Supabase requires email confirmation before a session is issued. The
registration form handles this by showing a "check your inbox" message when
`signUp` returns a user without a session. For faster local testing you can
disable email confirmation in the Supabase Auth settings.

## Security notes

- Row Level Security is enabled on every application table. The browser holds the
  public publishable (anon) key only, so it can never read or write rows that RLS
  does not explicitly allow.
- All mutations go through `security definer` RPCs that authorize the caller and
  run with an empty `search_path`. There are no direct client `insert`/`update`/
  `delete` policies for application data; even ownership changes (for example the
  room owner's `UPDATE` on `rooms`) are performed by RPCs.
- Table privileges are granted explicitly. `anon` can read no application table
  and execute no RPC; `authenticated` is granted `SELECT` on the read-only tables
  and `EXECUTE` only on the client-facing RPCs. Internal helpers
  (`check_rate_limit`, `queue_snapshot`, `friendship_pair_key`, the Realtime topic
  helpers) are not callable by `authenticated`. `public.rate_limit_events` and
  `public.room_invites` are not readable by any client role.
- The browser uses the public publishable (anon) key only. The service-role key
  must never be placed in a `VITE_*` variable or shipped to the client. The app
  refuses to start if it detects a service-role key in the environment.
- Profile creation runs in a `security definer` trigger with an empty
  `search_path`.

## Rate limits

Abuse protection is enforced atomically in the database via
`public.check_rate_limit(action, max, window_seconds)`. Counters are keyed per
user and action and are consumed only for successful RPC calls:

| Action           | Limit                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| `create_room`    | 10 per user per hour                                                   |
| `create_invite`  | 20 per user per hour, plus a maximum of 5 outstanding invites per room |
| `redeem_invite`  | 30 per user per hour                                                   |
| `request_friend` | 30 per user per hour                                                   |

Rate-limit failures raise the `rate_limited` error code, which the client maps to
a friendly message. Because counters are incremented inside the same transaction
as the RPC, a call that fails for another reason rolls back its counter: failed
redemptions of invalid or expired tokens are not durably counted, so they are not
rate limited.

## Realtime authorization

Realtime channels are private and authorized by RLS on `realtime.messages`
(policies created by `20261012090000_realtime_policies_partitioned.sql`):

- Room channels `presence:room:<id>`, `playback:<id>`, `queue:<id>`, and
  `room:<id>` require membership in the room. `room:<id>` carries live
  `rooms`/`room_members` changes so the member list updates without a reload.
- Social channels `social:user:<uid>` are readable only by the owning user.

`realtime.messages` is a partitioned table, so the original Milestone 8 migration
skipped its policy guard; the corrective migration accepts both ordinary and
partitioned tables and is safe to re-run.

Applying these migrations is not sufficient on a hosted project. Two dashboard
settings are required and cannot be set from SQL:

1. **Realtime → Settings → "Allow public access to channels" must be disabled.**
   With it enabled, clients can join channels without a read policy.
2. **RLS must be enabled on `realtime.messages`.** The schema is managed by
   Supabase and is locked against `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, so
   this must be toggled in the dashboard. The policies above only take effect once
   RLS is on.

Until both settings are in place, channels are still joinable by anyone who knows
the topic, even though the migrations are applied.
