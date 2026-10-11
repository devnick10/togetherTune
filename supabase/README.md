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

Apply migrations to a linked project:

```sh
supabase db push
```

Never edit an already-applied migration; add a new one instead.

## Email confirmation

By default Supabase requires email confirmation before a session is issued. The
registration form handles this by showing a "check your inbox" message when
`signUp` returns a user without a session. For faster local testing you can
disable email confirmation in the Supabase Auth settings.

## Security notes

- Row Level Security is enabled on `public.profiles`. Only authenticated users
  can read profiles, and users can update only their own row.
- The browser uses the public publishable (anon) key only. The service-role key
  must never be placed in a `VITE_*` variable or shipped to the client.
- Profile creation runs in a `security definer` trigger with an empty
  `search_path`.
