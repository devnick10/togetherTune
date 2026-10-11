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

## Environment variables

All configuration is documented in `.env.example`. Only variables prefixed with
`VITE_` are exposed to the browser bundle; never put privileged credentials in
them.

## Security

- Supabase Row Level Security is the source of truth for authorization.
- Service-role keys and provider secrets must never reach the frontend bundle.
- See `plan.md` sections 6 and 12 for the full requirements.
