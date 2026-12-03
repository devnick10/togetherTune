# Known limitations and future improvements

Recorded for the Milestone 10 release. Each item notes the current behavior and a
suggested follow-up.

## Verification gaps

- **Hosted Realtime is not yet verified end to end.** Private channel policies are
  installed by the Realtime migrations and pass the local Playwright suite, but
  enforcement on a hosted project also requires two dashboard settings (disable
  public channel access, enable RLS on `realtime.messages`). Until both are set and
  the hosted acceptance checklist is run, hosted channel isolation is only verified
  locally. See `docs/acceptance-test.md`.
- **Browser-to-browser audio audibility is unverified.** Playwright verifies that
  playback state, track, and position propagate; it cannot confirm that sound is
  audible on two separate physical output devices.
- **The local database harness stubs auth.** `scripts/db-tests/run.sh` runs plain
  Postgres 16 without the Realtime schema or GoTrue; it sets `request.jwt.claim.sub`
  directly. It proves RLS/RPC behavior but not Realtime policy evaluation. The
  Playwright suite covers local Realtime policy evaluation separately.

## Product scope

- **Mock catalog only.** Playback uses bundled sample tracks (`getSampleTrack`);
  there is no streaming-provider integration or rights management.
- **Rooms are two-person.** `create_room` defaults `max_members` to 2; larger rooms
  would require a product and RLS review.
- **Presence is advisory.** Online status is derived from Realtime presence and is
  never used for authorization. A user can appear offline while still authorized.
- **Fixed room/invite limits.** Invite TTL defaults to 168 hours, outstanding
  invites are capped at 5 per room, and rate-limit windows are fixed sliding
  windows per action rather than a token-bucket or leaky-bucket scheme.

## Reliability and security trade-offs

- **Failed operations do not consume rate-limit budget.** Counters are written in
  the same transaction as the business action, so a rejected call rolls the
  counter back. Successful operations are always limited, but repeated
  invalid-token redemptions are not durably counted (documented in
  `supabase/README.md`). A separate durable attempt counter would close this gap.
- **Service-role detection is a guard, not secret management.** The client refuses
  to start when it detects a service-role JWT or a service-role env var, but the
  real protection is never putting the key in `VITE_*` variables or the build.
- **No offline queue.** Network interruptions rely on resync-on-reconnect and React
  Query retries; there is no offline mutation queue.

## Future improvements

- Run the Playwright suite in CI (local Supabase service container or CLI) so the
  two-session journeys gate pull requests, not just local changes.
- Add a CI deploy job (hosting provider) with per-environment secrets, keeping
  production credentials out of the repository.
- Add durable, transaction-independent counting for failed sensitive operations if
  abuse of invalid attempts becomes a concern.
- Add pagination or virtualized lists for rooms, notifications, and listening
  history as data grows.
- Introduce real streaming playback with a server-issued authorization token and
  position reconciliation against the provider.
- Add structured client telemetry (opt-in, PII-free) for Realtime connection
  health and RPC error rates.
