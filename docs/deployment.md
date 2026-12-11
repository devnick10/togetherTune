# Production deployment (personal two-user app)

TogetherTune is a static Vite single-page app backed by Supabase. This is the
shortest safe path to a working private deployment for two people. It does not
require a paid plan or a formal release process.

- Frontend: static hosting (Vercel recommended; Netlify/Cloudflare Pages work too).
- Backend: one Supabase project (Auth, Postgres, Realtime).
- Playback: **Sample Audio** is the supported path. Audius remains experimental
  until separate legal/product clearance; keep it out of the supported
  expectation for production.
- Two users: the owner and one partner. Rooms hold 2 members.

## What you need

- A Supabase account and one project (free tier is sufficient for two users).
- A free static host account (Vercel/Netlify/Cloudflare Pages).
- This repository pushed to a Git remote the host can read.
- Node.js 24 and pnpm 11 locally only if you run the CLI/build yourself. The
  host installs dependencies during its own build.

## 1. Create the Supabase project

1. Create a project at <https://supabase.com/dashboard>.
2. In **Project Settings → API**, copy:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `Publishable key` (or legacy anon key) → `VITE_SUPABASE_PUBLISHABLE_KEY`
3. Never copy the `service_role`/secret key into a `VITE_*` variable. The app
   refuses to start if it detects one.

## 2. Apply database migrations (owner approval required)

`db push` targets the **local** database by default in current Supabase CLI
versions. Always pass `--remote` for the hosted project.

```sh
# Authenticate once (prefer a scoped personal access token in CI).
pnpm dlx supabase@latest login

# Link this checkout to the project (ref is the subdomain in the dashboard URL).
pnpm dlx supabase@latest link --project-ref <project-ref>
```

Preflight — confirm which migrations are pending:

```sh
pnpm dlx supabase@latest migration list --remote
pnpm dlx supabase@latest db push --dry-run --remote
```

Back up before applying anything to a project that already holds data:

```sh
pnpm dlx supabase@latest db dump --remote --file backup-$(date +%Y%m%d-%H%M%S).sql
```

> Free-plan automated backup availability varies. Verify the project's current
> backup status in the dashboard before relying on it, and keep the manual dump
> above. Store dumps outside the repository.

Apply every migration in filename order:

```sh
pnpm dlx supabase@latest db push --remote
```

Notes:

- Apply all migrations. The three Sample Audio tracks are seeded by
  `20261012030000_create_queue.sql`, so no separate seed step is required.
- Do not edit already-applied migrations. Future schema changes must be new
  migration files.
- `supabase/config.jsonc` is the local CLI config; it is not a production secret.

Verify the core objects exist:

```sh
pnpm dlx supabase@latest migration list --remote
```

## 3. Dashboard-only Realtime settings (owner approval required)

These cannot be set from SQL. Until both are done, anyone who knows a room topic
could join the channel even though migrations are applied.

1. **Realtime → Settings → “Allow public access to channels” = Disabled.**
2. Enable **RLS on `realtime.messages`** (dashboard-only; the schema is locked
   against DDL).

See `supabase/README.md` for the authorization model.

## 4. Auth redirect URLs

In **Authentication → URL Configuration**:

- **Site URL**: your production frontend URL, e.g. `https://togethertune.example`.
- **Redirect URLs**: add the same origin (and `http://localhost:5173` if you also
  develop locally). For a private two-user app, disable public sign-ups only if
  you also create both accounts manually; otherwise leave email sign-up enabled
  and confirm both inboxes.

If you want to skip email confirmation for just these two accounts, confirm their
addresses manually in **Authentication → Users** rather than globally disabling
confirmation.

## 5. Deploy the frontend (free static host)

The production build is emitted to `apps/web/dist`.

```sh
pnpm install --frozen-lockfile
pnpm --filter @togethertune/web build
```

### Vercel (recommended)

- Import the repository.
- **Root Directory**: `apps/web`
- **Framework Preset**: Vite (Vercel configures the build/output)
- **Build Command**: `cd ../.. && pnpm --filter @togethertune/web build`
- **Output Directory**: `dist`
- Add environment variables in **Project → Settings → Environment Variables**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
- Deploy. The Vite preset handles client-side routing fallback.

### Netlify / Cloudflare Pages

- Build command: `pnpm --filter @togethertune/web build`
- Publish directory: `apps/web/dist`
- Set the same two `VITE_*` variables.
- SPA fallback is provided by `apps/web/public/_redirects`
  (`/* /index.html 200`), copied into the build output.

`VITE_*` values are inlined at build time. Redeploy after changing them.

## 6. Post-deploy smoke test (owner performs with their partner)

No formal sign-off is required; just confirm the app works for the two of you.

1. Both register/sign in; each sees only their own home and rooms.
2. One creates a room and generates an invite; the other joins with the code.
3. Both appear in the member list and presence count without reloading.
4. One starts a Sample Audio track; the other hears it and both show `In sync`.
5. Pause/seek on either side; the other follows within about 2 seconds.
6. Queue: Add to queue, Play next, Play now, remove, and let a track auto-advance.
7. Shared playlists: create, add tracks, and play from a playlist.
8. Chat: send messages and add a song reaction from both accounts.
9. Reload both tabs; state and playback position restore. Try airplane mode/online
   to confirm reconnect.
10. Open the room URL in a third browser while signed out or as a non-member; it
    must not expose room data.

`docs/acceptance-test.md` contains the extended checklist if something fails.

## Rollback and recovery

Migrations are forward-only (there are no down migrations).

- If `db push --dry-run` shows unexpected migrations, stop before applying.
- If a migration fails on an empty/new project, fix forward with a new migration
  or recreate the project and re-apply.
- If a migration fails on a project with data, do not retry blindly. Restore the
  pre-migration dump, then investigate locally with `bash scripts/db-tests/run.sh`.
- Frontend rollback: redeploy the previous successful build from the host's
  deployment history. Database changes are independent of frontend rollback.

## Security rules

- The browser ships only the publishable key. Never set a service-role key in
  `VITE_*`.
- Keep `.env` and dumps out of Git.
- Row Level Security is the authorization source of truth; do not add direct
  client table writes.
- Keep Audius experimental until legal/product clearance; Sample Audio is the
  supported fallback.
