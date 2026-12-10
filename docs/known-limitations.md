# Known limitations and future improvements

Recorded through Milestone 17 product-polish diagnostics. Each item notes the
current behavior and a suggested follow-up.

## Milestone 17 scope notes

- **Operational logs are browser-console diagnostics, not a centralized sink.**
  Failures emit structured `[togethertune]` warnings with an allowlisted event,
  operation, reason, error name/code, and bounded numeric context. Chat bodies,
  track titles, names, emails, room/invite IDs, tokens, URLs, and raw error text
  are not logged. No remote telemetry, retention, or alerting is configured.
- **Drift correction logging is throttled.** A local correction emits at most one
  `playback.drift_corrected` warning per 10 seconds so a persistent offset cannot
  flood the console.
- **Keyboard and screen-reader paths are explicit.** Queue and playlist reordering
  use up/down buttons as the drag-and-drop alternative; the playback slider exposes
  a formatted `aria-valuetext`; track changes are announced politely; and the skip
  link moves keyboard focus into `main` via `tabIndex={-1}`.
- **Hosted/manual release gates remain open.** Automated tests run against local
  Supabase and headless browsers. Hosted Realtime settings, two physical output
  devices, and production provider/legal review still require the manual checklist
  and sign-off.

## Milestone 16 scope notes

- **Playback sync is measured, not sample-accurate.** While playing, each client
  samples local adapter drift once per second against the clock-skew-corrected
  authoritative estimate. The healthy target is at most 1 second of drift; a local
  seek correction runs only when drift exceeds 2 seconds. The visible sync badge
  reports “In sync” or “Resyncing.”
- **Pause snapshots the playhead.** The server keeps play/pause non-moving, so the
  client sends the estimated position as a seek when pausing. A reload or reconnect
  therefore restores the frozen position instead of jumping back to the last
  play/seek anchor.
- **Unchanged tracks stay loaded.** Play, pause, and seek reuse the active provider
  adapter; the client reloads or re-resolves a stream only when the catalog key
  changes or the provider adapter itself requires a refresh.
- **Reconnect and tab wake trigger a resync.** Realtime resubscribe, `online`, and a
  hidden-to-visible transition fetch the latest playback row. Realtime events older
  than the current revision remain ignored.
- **Artificial latency is covered in the default two-browser journey.** B’s
  playback RPC is delayed by 400 ms. The test asserts both clients report finite
  drift within the 1-second healthy target, the remote pause freezes within the
  2-second tolerance, and a paused reload restores position within 2 seconds.
- **Both members may control playback.** There is no host/DJ mode. The server
  revision is authoritative and the losing concurrent writer resyncs; database
  tests cover stale-revision rejection and serialized concurrent writes.
- **A non-Sample provider notice is shown in the room.** Audius playback remains
  experimental and conditional. Each listener uses their own official stream, so
  buffering, autoplay rejection, non-seekable streams, and network conditions can
  still widen drift beyond the healthy target.

## Milestone 15 scope notes

- **Audius is technically integrated but not production-cleared.** Search, track
  resolution, just-in-time stream URLs, and `HTMLAudioElement` playback are wired
  behind the provider interfaces. Sample Audio remains the default fallback. Legal
  and product review is still required before claiming free synchronized full-track
  listening is production-ready.
- **Audius persistence is reference-only.** The database stores provider and
  provider-prefixed catalog key (`audius:<track-id>`) with all display metadata
  `NULL`. Audius titles, artists, durations, artwork, signed stream URLs, and audio
  are not persisted. Sample tracks keep their existing metadata snapshots.
- **Audius metadata and stream URLs are session-cached in memory only.** Metadata
  is cached for 30 minutes. Signed stream URLs are treated as 5-minute client cache
  entries, although Audius content nodes currently accept `cidstream` signatures
  for up to 48 hours. A page reload drops both caches.
- **Audius stream recovery is automatic but bounded.** Client-expired or
  near-expiry signed URLs are refreshed before use, and load/play failures retry the
  stream once per track load. Autoplay rejection is reported without a retry, and
  the user must press play again. Repeated provider failures surface an actionable
  error instead of retrying indefinitely.
- **Non-seekable Audius streams disable seeking rather than failing.** If the media
  element reports no seekable ranges, seek requests are ignored. Range support
  varies by Audius content node and needs measurement with real tracks. Playback
  continues when a refresh produces a non-seekable stream.
- **Audius UI resolution falls back before metadata loads.** DB rows and reactable
  tracks can show `"Audius track"` until the client resolves metadata into its
  in-memory session cache. Attribution and `via Audius` source links appear only
  once metadata, including `sourceUrl`, is available; Sample tracks never show
  source links.
- **Two-browser Audius playback is validated only in headless browsers.** Gated
  Playwright tests load a real Audius track in two independent sessions and verify
  track convergence, play/pause, seek propagation, and reload restore. M16 adds
  drift sampling and reconnect coverage for sample playback. Audibility on separate
  output devices, autoplay behavior on user gestures, and live Audius end-of-track
  behavior remain unverified.

## Milestone 14 scope notes

- **Chat and system activity share one feed.** `room_feed_items` stores both
  message and activity rows so pagination, retention, and Realtime delivery use one
  ordered stream. System activity is visually distinct but not a separate table.
- **Queue activity is generic.** Queue triggers record `queue_updated` because the
  existing queue RPCs do not expose operation metadata. Activity does not
  distinguish append, reorder, remove, or play-next. Playback start, pause, resume,
  and stop are recorded precisely.
- **Chat is conversation, not music selection.** Chat does not add tracks or become
  a substitute for playlists and the queue.
- **Reactions are per room, track, and user.** Members can react to the currently
  playing track or any track in the room queue or shared playlists. Like and dislike
  are mutually exclusive; replay is independent. Reactions do not create
  notifications or activity items.
- **Feed retention is automatic and bounded.** Each room keeps only the newest 200
  feed items. Messages are paginated 30 at a time (maximum 50) with an older-page
  cursor. There is no message edit, delete, search, export, or permanent archive.
- **Moderation is limited to validation, RLS, and rate limits.** Messages are
  trimmed, capped at 500 characters, rate-limited to 20 per minute per user, and
  readable only by room members. Reactions are rate-limited to 60 per minute.
  There is no report, mute, block, profanity filter, or moderator removal flow.
- **Activity actors are snapshotted by reference, not copied.** Deleted profiles
  become “Someone” in the feed. Track titles resolve through the catalog join, so
  an activity can lose its title if the track catalog entry changes.
- **Realtime uses one `chat:<room-id>` channel.** The hook combines feed, reaction,
  playback, queue, and playlist subscriptions because the channel helper does not
  reference-count. Clients resync visible state after `SUBSCRIBED` and when the
  relevant tables change.

## Milestone 13 scope notes

- **The queue remains separate from shared playlists.** Playlists are saved
  collections; the queue is the ordered intent for the current listening session.
  Milestone 13 does not merge the two or add personal/private queues.
- **Play now is not a queue mutation.** It changes the authoritative room playback
  row through the existing playback RPC and revision. Queue edits remain guarded by
  the queue revision, so a stale queue change cannot overwrite playback choices and
  vice versa.
- **End-of-track and removal behavior is unchanged.** A natural track end starts the
  next queue entry after the current track, wrapping to the first entry; an empty
  queue pauses at the end. Removing the playing entry does not stop playback, and
  the next natural end advances from the authoritative current track. Unavailable
  tracks are rejected by the queue/playback RPCs and do not mutate state.
- **Play next has a defined fallback.** It inserts after the first queue entry
  matching the authoritative playing track. When nothing is playing or the playing
  track is not queued, it inserts at the front because that entry will play next.
- **Drag-and-drop uses native browser events, with buttons as the accessible
  alternative.** Pointer dragging is a convenience; the up/down buttons remain the
  keyboard and screen-reader path for reordering. Touch drag behavior depends on the
  browser and is not separately optimized in this milestone.
- **Queue feedback is lightweight.** Queue rows show who added each track and the
  header shows the last editor. Milestone 14 adds the room activity feed, chat, and
  reactions without changing the queue revision model.
- **Provider, hosted deployment, and local Realtime cold-start gaps stay deferred.**
  Milestone 13 keeps sample-track playback and does not apply hosted migrations or
  change the local Realtime startup behavior.

## Verification gaps

- **Real-provider playback is validated only in gated headless tests.**
  Milestone 15.2 added the Audius search, resolution, stream, and playback path. The
  default suite still uses bundled sample tracks; `AUDIUS_LIVE_E2E=1` and
  `AUDIUS_EXPIRY_E2E=1` exercise real two-browser Audius playback and client-TTL URL
  refresh. Audibility, autoplay on user gestures, and live Audius end-of-track
  behavior remain unverified. Server-signature expiry is not tested end to end
  because current content nodes accept signatures for 48 hours; refresh, retry-once
  recovery, stale-request races, and paused-intent preservation are covered by unit
  tests.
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
- **Local Realtime cold starts can delay the first subscription.** After an idle
  period, one Milestone 12 Playwright run missed the first presence update until
  the Realtime tenant initialized. Immediate reruns and the final full suite
  passed. CI should warm the Realtime stack or retry the first Realtime assertion.

## Product scope

- **Sample remains the default catalog; Audius is an opt-in search path.** Playback
  and shared playlists still use bundled sample tracks for deterministic defaults
  and tests. The registry also includes Audius, and the queue/playlist panels expose
  Audius search. Audius playlists and queue entries persist stable IDs only, so
  playlist adds are validated against the registered provider before the database
  stores a reference.
- **Provider rights and synchronization need legal review.** Audius's OML grants
  music-player streaming/public-performance rights and its API does not ban the
  intended use, but neither Audius nor the Jamendo fallback explicitly names
  synchronized listening. The app plans to coordinate two independent official
  streams, not proxy or rebroadcast one stream. This interpretation needs legal
  confirmation before production.
- **Provider metadata caching is constrained.** Milestone 15.2 resolves the
  Audius concern by persisting only stable IDs and keeping Audius metadata in a
  session memory cache. Sample tracks still persist provider-neutral metadata
  snapshots. Any future durable Audius metadata cache would require a fresh terms
  review.
- **Audius stream behavior varies by content node.** The POC observed
  `206 Partial Content`, `audio/mpeg`, and `accept-ranges: bytes` on one track, but a
  separate earlier test returned `200` and ignored Range. Content nodes currently
  accept `cidstream` signatures for up to 48 hours, so the client's 5-minute TTL is a
  conservative refresh policy rather than a server-enforced expiry. Seeking still
  varies per stream, and Audius buffering can widen drift beyond the sample-playback
  target.
- **Rooms are two-person.** `create_room` defaults `max_members` to 2; larger rooms
  would require a product and RLS review.
- **Presence is advisory.** Online status is derived from Realtime presence and is
  never used for authorization. A user can appear offline while still authorized.
- **Fixed room, invite, and playlist limits.** Invite TTL defaults to 168 hours,
  outstanding invites are capped at 5 per room, rooms have at most 2 members, and
  each room is capped at 20 playlists with 100 tracks each. Playlist names are
  limited to 60 characters and unique per room, case-insensitively. Chat messages
  are capped at 500 characters, room feeds retain 200 items, and messages/reactions
  use fixed per-user rate-limit windows. Rate-limit windows are fixed sliding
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
- **Optimistic playlist edits can briefly revert.** Playlist creates, renames,
  deletes, and track changes render immediately, then reconcile with the server
  snapshot. A rejected or stale revision refreshes the playlist state, so a failed
  optimistic change can visibly disappear. Conflicting simultaneous edits surface
  an error instead of retrying automatically.

## Future improvements

- Run the Playwright suite in CI (local Supabase service container or CLI) so the
  two-session journeys gate pull requests, not just local changes.
- Add a CI deploy job (hosting provider) with per-environment secrets, keeping
  production credentials out of the repository.
- Add durable, transaction-independent counting for failed sensitive operations if
  abuse of invalid attempts becomes a concern.
- Add pagination or virtualized lists for rooms, notifications, listening history,
  and playlist tracks if the current caps become insufficient.
- Add private-room moderation and safety controls: message deletion, reports,
  blocking, audit history, and an operator removal path. Current chat safety is
  limited to membership RLS, validation, and rate limits.
- Introduce real streaming playback after legal review of the selected provider's
  terms, with official playback, attribution, session-safe metadata caching, and
  position reconciliation against the provider.
- Add structured client telemetry (opt-in, PII-free) for Realtime connection
  health and RPC error rates.
