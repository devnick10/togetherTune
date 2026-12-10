# Operations and recovery

This project is a static client with Supabase and optional provider dependencies.
Operational diagnostics are emitted from the browser as structured warnings under
the `[togethertune]` prefix. There is no centralized log sink in this repository
yet.

## Diagnostic contract

`apps/web/src/lib/operationalLog.ts` allowlists fields before writing to
`console.warn`:

- `channel`, `operation`, `provider`, `status`
- `reason`, `errorName`, `errorCode`
- `driftMs`, `thresholdMs`, `revision`

Allowed values are whitespace-normalized and truncated to 120 characters. The
logger never accepts chat bodies, track titles, names, emails, room IDs, invite
codes, tokens, URLs, or raw provider/database error text. Error classification
uses only safe reason buckets such as `revision_conflict`, `rate_limited`,
`not_a_member`, `room_inactive`, `autoplay_blocked`, `provider_error`, `network`,
`timeout`, and `aborted`.

## Event reference

| Event                        | Meaning                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| `playback.command_failed`    | A local play/pause/seek/track change was rejected or failed.    |
| `playback.provider_error`    | The active provider adapter reported a load/play failure.       |
| `playback.resync_failed`     | Fetching the authoritative playback row failed.                 |
| `playback.drift_corrected`   | Local drift exceeded the correction threshold; throttled 10s.   |
| `playback.channel_error`     | Playback Realtime reported `CHANNEL_ERROR` or `TIMED_OUT`.      |
| `queue.mutation_failed`      | Enqueue/play-next/remove/reorder was rejected; state refreshes. |
| `queue.resync_failed`        | Fetching the queue snapshot failed.                             |
| `queue.channel_error`        | Queue Realtime reported `CHANNEL_ERROR` or `TIMED_OUT`.         |
| `playlist.mutation_failed`   | A shared playlist mutation was rejected; state refreshes.       |
| `playlist.resync_failed`     | Fetching the playlist snapshot failed.                          |
| `playlist.channel_error`     | Playlist Realtime reported `CHANNEL_ERROR` or `TIMED_OUT`.      |
| `chat.send_failed`           | Sending a chat message failed; the composer retains the draft.  |
| `chat.reaction_failed`       | A song reaction toggle failed.                                  |
| `chat.feed_sync_failed`      | Loading or paging the room feed failed.                         |
| `chat.reactions_sync_failed` | Loading reactable tracks or reaction summaries failed.          |
| `chat.channel_error`         | Chat Realtime reported `CHANNEL_ERROR` or `TIMED_OUT`.          |
| `provider.search_failed`     | Provider catalog search failed.                                 |
| `provider.resolve_failed`    | Provider metadata resolution failed.                            |

Logs are best-effort diagnostics, not an audit trail. If a future deployment adds
remote telemetry, preserve this allowlist and review the destination's retention
and privacy settings before enabling it.

## Recovery procedures

### Playback error or stuck sync badge

1. Press **Retry sync** if the playback panel shows an error.
2. For an autoplay rejection, press **Play** again; browsers require a fresh user
   gesture.
3. If an Audius track fails repeatedly, switch to a Sample Audio track and check
   the provider status. Audius remains experimental and region/gating dependent.
4. Inspect `[togethertune] playback.*` warnings for the event, reason, and error
   code only. Do not paste raw application state or message contents into tickets.

### Queue or playlist revision conflict

A conflict means another member committed first. The client automatically refreshes
the affected snapshot; use **Retry sync** if the refreshed state does not appear.
Do not retry blindly with stale browser state; the server intentionally rejects it.

### Chat send or feed failure

The draft remains in the composer when `chat.send_failed` occurs. Retry after the
connection recovers. Realtime resubscribe and the panel's **Retry sync** reload the
latest feed. Messages are retained newest-first per room (200 items) and are not an
archive.

### Realtime disconnect

Room badges show `Live` only after `SUBSCRIBED`. On `CHANNEL_ERROR`/`TIMED_OUT`,
the client logs the channel event and surfaces sync/retry affordances. Playback
also resyncs on `online`, tab visibility return, and remount. If reconnect loops,
reload the page and verify the hosted Realtime settings in `supabase/README.md`.

### Provider or Supabase outage

- Supabase/Auth outage: users see friendly error states, not raw Postgres text.
  Retry after the service recovers; there is no offline mutation queue.
- Audius outage/rate limiting: search or playback errors are shown in the UI;
  fall back to Sample Audio.
- Expired Audius stream: the client refreshes the signed URL automatically using a
  conservative 5-minute TTL, then retries once. Repeated failures are not retried
  indefinitely.

### Local verification

```sh
pnpm dlx supabase@latest start
pnpm dlx supabase@latest db reset
pnpm typecheck && pnpm lint && pnpm test && pnpm build
bash scripts/db-tests/run.sh
pnpm e2e
```

The gated provider checks are `pnpm e2e:audius` and `pnpm e2e:audius:expiry`.
The hosted two-device release gate remains `docs/acceptance-test.md`.

## Dependencies and limits

- Supabase provides Auth, Postgres, RPCs, and Realtime. Hosted plan limits,
  Realtime quotas, and project pausing must be monitored in the Supabase dashboard.
- Audius API/content nodes are a free external dependency with no SLA and variable
  stream behavior. Sample Audio has no provider dependency.
- Static hosting serves `apps/web/dist`; no server-side job runner or log collector
  is included. Free-tier hosting, build minutes, and bandwidth limits depend on the
  selected provider.
- Product limits: 2 members per room, 5 outstanding invites, 20 playlists per room
  with 100 tracks each, 500-character messages, 200 retained feed items, and fixed
  per-user rate-limit windows. See `known-limitations.md` for details.
