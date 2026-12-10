# Architecture overview

TogetherTune is a static React/Vite client backed by Supabase. There is no
application server in this repository; authorization and shared state live in
Postgres, Auth, and Realtime.

## Runtime topology

```text
Two browser sessions
  └── React SPA (apps/web, static Vite build)
        ├── Supabase Auth .............. sessions and profiles
        ├── Postgres + RPCs ............ rooms, playback, queue, playlists, chat
        ├── Supabase Realtime .......... private room-scoped channels
        └── Music providers ............ Sample Audio (default), Audius (conditional)
```

Both sessions talk directly to Supabase with the publishable key. The client must
never contain a service-role key; `apps/web/src/lib/env.ts` refuses to configure
the app if one is detected.

## Shared state model

- Postgres is authoritative for playback, queue, and playlist snapshots.
- Each mutable domain has its own revision. A stale write is rejected, and the
  losing client refreshes instead of overwriting newer state.
- Clients apply optimistic updates for playback and playlist actions, then accept
  the committed RPC result only when it is not older than what is displayed.
- Playback reconciliation keeps the active provider track loaded, seeks to the
  clock-skew-corrected position, and corrects local drift only beyond 2 seconds.
- Pausing snapshots the playhead through the seek path because play/pause alone
  does not move the stored position.
- Realtime channels are room-scoped and private. Playback also resyncs on
  `online`, tab visibility return, and Realtime resubscribe.

## Database and security

- RLS is the source of truth for room, playlist, queue, chat, reaction, social,
  and playback access.
- Mutations use security-definer RPCs with membership checks, validation,
  revision guards, and rate limits.
- The database tests in `scripts/db-tests/run.sh` exercise RLS visibility, RPC
  authorization, validation, rate limits, and concurrency guards against a
  throwaway Postgres container.
- Hosted projections must additionally complete the two dashboard-only Realtime
  settings documented in `supabase/README.md`.
- Browser logs must not include chat bodies, track titles, names, emails, room or
  invite identifiers, tokens, URLs, or raw provider/database errors. See
  `docs/operations.md` for the diagnostic contract.

## Music providers

- Sample Audio remains the deterministic default and test provider. It generates
  tones locally and needs no external service.
- Audius is integrated behind the provider interface but remains conditional on
  legal/product review. Search, metadata, and signed stream URLs are resolved
  just in time; audio is played from the official stream by each listener.
- Audius metadata and stream URLs are cached in memory only. Database rows store
  provider plus catalog key, not titles, artwork, or audio.
- Do not proxy, download, extract, or re-stream provider audio, and do not bypass
  DRM or ads.

## Deployment

- Build with `pnpm --filter @togethertune/web build`; deploy `apps/web/dist` as a
  static site.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are inlined at build
  time. Keep production values separate and never configure a service-role key.
- Apply migrations before deploying, then complete the hosted Realtime settings.
- Run the full automated suite and the hosted/two-device manual acceptance gate in
  `docs/acceptance-test.md` before tagging a release.

## Related documentation

- [`../README.md`](../README.md) — setup, scripts, deployment summary.
- [`../supabase/README.md`](../supabase/README.md) — migrations, rate limits,
  hosted Realtime settings.
- [`operations.md`](operations.md) — diagnostic events, privacy, recovery.
- [`known-limitations.md`](known-limitations.md) — current scope and gaps.
