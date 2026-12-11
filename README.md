# TogetherTune

Real-time social listening. TogetherTune lets two people in different locations
join a private room, share listening activity, synchronize playback state, and
enjoy music together.

This repository is a pnpm + Turborepo monorepo. See `plan.md` for the full
product and engineering plan.

## Requirements

- Node.js 24 (LTS). The expected major version is pinned in `package.json`.
- pnpm 11, pinned via the `packageManager` field.

Enable the pinned pnpm version with Corepack:

```sh
corepack enable
```

## Getting started

```sh
pnpm install
cp .env.example .env
pnpm dev
```

The web app runs at http://localhost:5173.

Authentication, the database, and migrations are managed by Supabase. See
`supabase/README.md` for running the local CLI, applying migrations, and the
email-confirmation settings.

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — runtime topology, shared state,
  security, providers, and deployment.
- [`docs/operations.md`](docs/operations.md) — diagnostic events, privacy
  boundaries, dependency limits, and recovery procedures.
- [`docs/deployment.md`](docs/deployment.md) — production deployment runbook for
  the personal two-user app (hosting, migrations, backups, rollback, smoke test).
- [`docs/acceptance-test.md`](docs/acceptance-test.md) — manual two-session
  release checklist (presence, playback, queue, reconnection, mobile, security).
- [`docs/known-limitations.md`](docs/known-limitations.md) — current limitations
  and future improvements.
- [`supabase/README.md`](supabase/README.md) — migrations, rate limits, and the
  hosted Realtime settings required for channel isolation.

## Workspace layout

```text
togethertune/
├── apps/
│   └── web/                 # React + Vite web application
├── packages/
│   ├── shared/              # Zod schemas, shared types, and constants
│   ├── eslint-config/       # Shared ESLint flat configs
│   └── typescript-config/   # Shared tsconfig presets
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
└── .env.example
```

## Scripts

| Command             | Description                                    |
| ------------------- | ---------------------------------------------- |
| `pnpm dev`          | Run all workspace dev servers (Vite for `web`) |
| `pnpm build`        | Type-check and build all packages and apps     |
| `pnpm lint`         | Run ESLint across the workspace                |
| `pnpm typecheck`    | Run TypeScript checks across the workspace     |
| `pnpm test`         | Run tests across the workspace                 |
| `pnpm format`       | Format files with Prettier                     |
| `pnpm format:check` | Verify formatting without writing changes      |

Turborepo runs each task in dependency order. Filter a single workspace, for
example `pnpm exec turbo run build --filter=@togethertune/web`.

## Testing

- `pnpm test` runs Vitest unit and component tests (React Testing Library with a
  jsdom environment) for the web app and shared package.
- `bash scripts/db-tests/run.sh` boots a throwaway Postgres 16 Docker container,
  applies the auth stub and every migration, then asserts RLS visibility, RPC
  authorization, rate limits, validation, and concurrency guards. Docker is
  required and the script is safe to re-run.
- `pnpm e2e` runs the Playwright suite against the local Supabase stack with two
  isolated browser sessions. It covers registration, settings and sign-out,
  room create/invite/join, live membership and presence, playback and queue sync,
  reconnection, keyboard and skip-link accessibility, mobile layout, non-member
  isolation, the invite cap, and the friend-request notification flow. Docker and the Supabase CLI are required:
  `pnpm dlx supabase@latest start`, then
  `pnpm dlx supabase@latest db reset` to apply migrations. Install the browser
  once with `pnpm --filter @togethertune/web e2e:install`. The manual audio
  checklist in `docs/acceptance-test.md` remains for verifying real sound between
  two physical devices.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and every pull request. It
checks formatting, lint, type checking, unit/component tests, and the production
build, then runs the database suite using the runner's Docker. Dependencies are
installed with `--frozen-lockfile` and cached through `actions/setup-node`.

## Deployment

The frontend is a static Vite build emitted to `apps/web/dist`:

```sh
pnpm --filter @togethertune/web build
```

`VITE_*` variables are inlined at build time, so set them in the hosting
provider's production environment (never commit them) and keep production values
separate from development:

- `VITE_SUPABASE_URL` — the production project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — the production publishable/anon key only.

Never configure a service-role key; the app refuses to start if it detects one.
Before deploying, apply all migrations to the hosted project and complete the
hosted Realtime settings listed in `supabase/README.md`. Note that current
Supabase CLI versions target the local database by default, so use
`pnpm dlx supabase@latest db push --remote`.

See [`docs/deployment.md`](docs/deployment.md) for the complete step-by-step
runbook, including backups, preflight checks, hosting configuration, rollback,
and the post-deploy smoke test.

## Environment variables

All configuration is documented in `.env.example`. Only variables prefixed with
`VITE_` are exposed to the browser bundle; never put privileged credentials in
them.

## Security

- Supabase Row Level Security is the source of truth for authorization.
- Service-role keys and provider secrets must never reach the frontend bundle.
- See `plan.md` sections 6 and 12 for the full requirements.
