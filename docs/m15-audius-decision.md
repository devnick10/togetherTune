# M15.1 — Audius provider decision and implementation delta (planning)

Status: **M15.2 technical implementation complete locally; no hosted DB changes; production synchronized listening still gated by legal review.**  
Date: 2026-12-09  
Decision: **Option A approved** — Audius-first, IDs-only persistence for Audius, sample provider unchanged, production synchronized listening still gated by legal review.

## 1) Decision summary

- Implement Audius first behind existing `MusicProvider` and `PlaybackAdapter` interfaces.
- Keep `Sample Audio` available as fallback/testing provider.
- Audius persistence is **reference-only**:
  - persist only `provider` + stable Audius track ID (`catalog_key`)
  - resolve metadata in-session only (memory cache)
  - resolve stream URLs just before playback
  - never persist signed URLs, stream responses, or audio
  - never persist Audius metadata snapshots in playlists or queue
- Legal/product gate: synchronized listening is **not production-cleared**. M15 work is technical validation only; do not claim free synchronized full-track listening is production-ready.

## 2) Non-negotiable rules

1. Keep Sample Audio available as fallback/testing provider.
2. Never proxy, download, store, or rebroadcast Audius audio.
3. Do not claim free synchronized full-track listening is production-ready until legal/technical questions are resolved.
4. No existing migration files edited. Any schema change is a new migration only after explicit approval.
5. No hosted Supabase changes.

## 3) Current-state audit (M12/M13/M14)

### Persistence / DB

- `public.tracks` (`20261012030000_create_queue.sql`): `catalog_key` PK, `provider` NOT NULL, `title` NOT NULL, `artist` NULL, `duration_ms` NOT NULL, `artwork_url` added later as nullable. Seeded with 3 sample rows. Unique `(provider,catalog_key)`.
- `public.shared_tracks` queue (`20261012030000`): stores IDs only (`track_id -> tracks.catalog_key`), plus position/added_by/created_at. No track metadata snapshot.
- Queue RPCs (`enqueue_track`, `enqueue_track_next`) require track row exists in `tracks`.
- Playback (`20261012020000_create_playback.sql`): stores `track_id` only; `update_room_playback` validates length/status/position but not catalog existence; trigger `validate_playback_track` (`20261012030000`) enforces `track_id` exists in `tracks`.
- Playlists (`20261208000000_create_playlists.sql`): `playlist_tracks` stores metadata snapshot (`title` NOT NULL, `duration_ms` NOT NULL > 0, `artist`/`artwork_url` nullable) and FK `(provider,catalog_key) -> tracks(provider,catalog_key)`. `add_playlist_track` requires track row exists and copies metadata from `tracks`.
- M14 feed (`20261208020000_room_chat_social.sql`): `room_feed_items` stores `track_id` only (no title snapshot). `room_song_reactions` stores `track_id` only. Good for IDs-only.
- M14 read RPCs:
  - `list_room_feed` LEFT JOINs `tracks` and returns `t.title` as `track_title` (nullable). No snapshot stored.
  - `list_room_reactable_tracks` INNER JOINs `tracks` and returns `t.title`, `t.artist`; groups/orders by title. This assumes DB metadata exists.
- Listening history (`20261012040000_create_social.sql`) stores `track_id` only; join returns `t.title`/artist/duration via tracks. No title snapshot in history row.
- Notifications payloads are server-built for friend events only; no track metadata.

### Client

- `MusicProvider`/`PlaybackAdapter` boundary exists (`apps/web/src/features/music/types.ts`, `apps/web/src/features/playback/*`).
- Registry resolves tracks across registered providers (`resolveMusicTrack`); currently sample-only.
- Queue UI resolves titles client-side via registry (`QueuePanel` -> `resolveMusicTrack`, fallback "Unknown track").
- Playback resolves client-side via registry.
- Playlist UI renders stored snapshot fields (`PlaylistPanel` uses `track.title/duration/artist` from snapshot) and adds by passing selected `MusicTrack`.
- Playlist API sends `provider + catalog_key` only.
- Room social parser requires reactable track `title` string (`state.ts`); UI renders `track.title`. Feed parser accepts nullable `track_title` and activity text falls back to "a track".
- `ProviderPlaybackAdapter` already routes by track provider.

### Audit conclusion (IDs-only risk areas)

No existing table stores Audius title in a dedicated Audius snapshot today except playlist_tracks snapshot columns (design issue for M15, not existing data). M14 activity/feed/reactions/history/queue/playback store only `track_id`. The main IDs-only gaps are:

- `tracks`/`playlist_tracks` NOT NULL metadata constraints
- `add_playlist_track` copies metadata from `tracks`
- enqueue/playback validation requires track row present in `tracks`
- `list_room_reactable_tracks` inner-joins titles and client requires title
- playlist rendering assumes snapshot metadata is present
- listening history/read models that join track metadata need null-safe handling
- no Audius provider/resolve/session cache yet

## 4) Proposed schema delta (Option A, new migration only; NOT created/applied)

```sql
-- PROPOSED ONLY — do not apply without explicit approval.
-- New migration: 2026xxxxxx_audius_reference_tracks.sql

begin;

-- 1) Tracks: allow reference-only rows for Audius (no metadata persisted).
alter table public.tracks
  alter column title drop not null,
  alter column duration_ms drop not null;

alter table public.tracks
  drop constraint if exists tracks_duration_ms_check;

alter table public.tracks
  add constraint tracks_duration_ms_check
  check (duration_ms is null or duration_ms > 0);

alter table public.tracks
  add constraint tracks_provider_metadata_shape check (
    (
      provider = 'sample'
      and title is not null
      and char_length(btrim(title)) between 1 and 200
      and duration_ms is not null
      and duration_ms > 0
    )
    or (
      provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null
    )
  );

comment on table public.tracks is
  'Playable track references. Sample rows may persist display metadata; Audius rows are reference-only (provider+catalog_key) and must not persist metadata, URLs, or audio.';

-- 2) Playlist track snapshots: sample keeps snapshot; Audius stores reference only.
alter table public.playlist_tracks
  alter column title drop not null,
  alter column duration_ms drop not null;

alter table public.playlist_tracks
  drop constraint if exists playlist_tracks_duration_ms_check;

alter table public.playlist_tracks
  add constraint playlist_tracks_duration_ms_check
  check (duration_ms is null or duration_ms > 0);

alter table public.playlist_tracks
  add constraint playlist_tracks_provider_metadata_shape check (
    (
      provider = 'sample'
      and title is not null
      and char_length(btrim(title)) between 1 and 200
      and duration_ms is not null
      and duration_ms > 0
    )
    or (
      provider = 'audius'
      and title is null
      and artist is null
      and duration_ms is null
      and artwork_url is null
    )
  );

-- 3) Internal helper: ensure a valid reference row exists (IDs-only for Audius).
create or replace function public.ensure_track_reference(p_provider text, p_catalog_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_provider = 'sample' then
    -- Sample tracks must already exist in catalog (seeded/managed).
    if not exists (
      select 1 from public.tracks where provider = p_provider and catalog_key = p_catalog_key
    ) then
      raise exception 'invalid_track';
    end if;
    return;
  end if;

  if p_provider = 'audius' then
    if p_catalog_key is null or char_length(p_catalog_key) not between 1 and 200 then
      raise exception 'invalid_track';
    end if;
    -- Reference only. No metadata, no URL.
    insert into public.tracks (provider, catalog_key, title, artist, duration_ms, artwork_url)
    values (p_provider, p_catalog_key, null, null, null, null)
    on conflict (catalog_key) do nothing;
    return;
  end if;

  raise exception 'invalid_track';
end;
$$;

revoke all on function public.ensure_track_reference(text, text) from public, anon, authenticated;

-- 4) Playback validation: allow known reference; do not require title.
create or replace function public.validate_playback_track()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.track_id is not null and not exists (
    select 1 from public.tracks where catalog_key = new.track_id
  ) then
    raise exception 'invalid_track';
  end if;
  return new;
end;
$$;

-- 5) Queue RPCs: ensure reference row exists before enqueue.
-- enqueue_track / enqueue_track_next: replace "exists in tracks" guard with
--   perform public.ensure_track_reference('sample'/'audius'? see API delta), or
--   accept provider+catalog_key and call ensure_track_reference.
-- Preferred API delta below adds provider-aware enqueue path.

-- 6) add_playlist_track: no metadata copy for Audius.
-- Replace track lookup/copy with ensure_track_reference + provider-aware insert:
--   - sample: read tracks row, copy metadata snapshot as today
--   - audius: ensure reference row exists, insert playlist_track with NULL metadata

-- 7) list_room_reactable_tracks: do not require DB title.
-- Return provider and nullable title/artist; left join tracks; order by
-- coalesce(t.title, c.track_id).
-- 8) list_room_feed: already left joins tracks; keep nullable track_title.
-- 9) listening history title joins remain nullable-safe (left join).

commit;
```

Notes:

- This is a **delta sketch**, not a migration file. Exact SQL must be validated against current DB state and tests before creating a migration.
- The `tracks_provider_metadata_shape` CHECK intentionally names allowed providers. If a new provider is added later, migration must update the constraint deliberately (good guardrail for IDs-only rules).

## 5) Proposed RPC/API delta

### Queue

Current: `enqueue_track(p_room_id, p_expected_revision, p_track_id)` and `enqueue_track_next(...)` take only `track_id` and require existing tracks row.

Proposed (backward-safe):

- Add new RPCs or extend with `p_provider` + `p_catalog_key` (preferred explicit) while keeping old sample-only path working during transition.
- Preferred:
  - `enqueue_track(p_room_id, p_expected_revision, p_provider, p_catalog_key)`
  - `enqueue_track_next(p_room_id, p_expected_revision, p_provider, p_catalog_key)`
- Server behavior:
  - validate provider/catalog key format
  - `perform public.ensure_track_reference(p_provider, p_catalog_key)`
  - for sample, require existing seeded metadata row
  - for audius, create reference-only row if missing
  - insert queue row with `track_id = p_catalog_key` as today

Client/API:

- update `apps/web/src/features/queue/api.ts` to pass provider + catalog key.
- keep `trackId` field name in app state as catalog key for compatibility, but include provider where needed.

### Playback

- Keep `update_room_playback` payload as `track_id` (catalog key) to avoid broad churn.
- Before/when calling playback, ensure reference exists through queue/add/resolve path; trigger remains final guard.
- Add provider-aware validation only if needed; minimal path is reference-row existence.
- Client resolves playable `MusicTrack` by provider+catalogKey before loading adapter.

### Playlists

- `add_playlist_track` keeps signature `(room_id, expected_revision, playlist_id, provider, catalog_key)`.
- Server behavior:
  - sample: existing behavior (require track metadata row, snapshot metadata)
  - audius: ensure reference row exists; insert playlist_tracks row with NULL title/artist/duration_ms/artwork_url; do **not** read or store Audius metadata
- `get_room_playlists` may return null metadata for Audius rows; client must resolve display metadata via provider registry/session cache.

### Social/feed

- `list_room_reactable_tracks`: return `provider`, `track_id/catalog_key`, nullable `title`, nullable `artist`, `sources`; LEFT JOIN tracks; do not drop rows with null title.
- `list_room_feed`: keep `track_title` nullable (already). No change needed except maybe return provider if useful.
- UI `parseRoomReactableTracks` must accept null title/artist and provide fallback label (`"Unknown track"` / resolve via provider).
- UI activity description already falls back to `"a track"`.

### Listening history (audit)

- History rows store IDs only; no schema change needed.
- Any UI that renders listening history must resolve via provider registry and handle missing metadata.

## 6) Client/type delta (planned)

- Keep `MusicTrack` as provider-neutral resolved metadata shape.
- Add unresolved-reference handling where needed (playlists/reactable tracks may have IDs without DB metadata):
  - option: `ResolvedTrack` vs `TrackReference` types, or allow nullable metadata in UI view model.
- Add `apps/web/src/features/music/audiusProvider.ts`:
  - `browse()` can return [] or curated search results; no persisted catalog.
  - `resolveTrack(catalogKey)` reads in-memory session cache only.
  - `search(query)` calls Audius API.
- Add in-memory session cache (`Map`/module cache) keyed by `provider:catalogKey` for metadata and short-lived stream URL resolution; cleared on reload/session end naturally.
- `createPlaybackAdapter()` returns `AudiusAudioAdapter` (HTMLAudioElement). It resolves stream URL just before play/load; no URL persistence.
- Registry registers `[sampleMusicProvider, audiusMusicProvider]`; default remains sample for deterministic flows/tests.
- `QueuePanel`/`PlaybackBar`: continue resolving through registry; show fallback when unresolved.
- `PlaylistPanel`: when snapshot row has null metadata (Audius), resolve through registry/cache; show loading/fallback; never write metadata back.
- Room social: resolve reactable track labels client-side when DB title is null.

## 7) Caching / security / compliance rules

- Audius metadata cache: in-memory only, session-scoped, best-effort.
- Stream URL: resolve immediately before playback; do not store in React state that is persisted, localStorage, DB, logs, or query params beyond transient request use.
- No `api_key`/bearer token in browser secrets beyond what Audius terms allow (read endpoints worked without key; if key used later, keep publishable-only and review terms). No bearer token.
- No proxy/download/rebroadcast; use official stream endpoint/returned URL directly.
- Filter to API-enabled, `is_streamable`, non-gated tracks.
- Handle 401/403/404/410/451/gone/expired URL by re-resolving once, then user-facing error.
- Keep attribution (artist/title/source link to Audius permalink) in UI.

## 8) Validation / test plan (for M15.2+)

- DB tests:
  - sample track rows still require metadata
  - Audius reference row allowed with null metadata only
  - playlist_tracks accepts sample snapshots and Audius null-metadata refs; rejects Audius metadata payloads
  - enqueue/add_playlist/playback accept Audius reference IDs after ensure-reference path
  - list_room_reactable_tracks/feed return Audius refs without crashing/null-title assumptions
- Unit tests:
  - Audius API client search/resolve filters gated/unstreamable tracks
  - session cache is memory-only and keyed by provider+id
  - stream URL is resolved just-in-time and not persisted
  - adapter retries once on expired URL/load error
  - non-seekable/range-missing handling does not crash; seek disables/falls back gracefully
- Existing sample tests remain green.
- Manual two-browser technical validation only (not legal clearance): play/pause/seek/track change/reconnect.

## 9) Risks / open decisions

- `tracks.catalog_key` is global PK (not provider-scoped). Provider collisions are unlikely but possible; keep provider-prefixed key format for Audius (e.g. `audius:<id>`) or enforce provider-aware uniqueness in code/RPCs.
- `listening_history` currently joins `tracks` for title/artist; with Audius null metadata, history UI needs client-side resolution/fallback.
- Reaction picker currently depends on reactable track titles; null-title rows need client resolution.
- Audius API ToS allows session caching only; metadata-in-memory complies, but any future persistent metadata cache would require review.
- Stream URLs/signatures are time-bound; never log full signed URLs.
- Range/seek support is inconsistent across content nodes (observed 200 no-range on one node, 206 on POC node). Adapter must detect `seekable`/range support.
- Legal review still required before production/public synchronized-listening claim.

## 10) M15.2+ implementation sequence (after this plan is approved)

1. M15.2: Audius API client + search (no DB).
2. M15.3: track resolution + attribution + in-memory session cache.
3. M15.4: HTMLAudio playback adapter.
4. M15.5: unavailable/expired URL/non-seekable handling.
5. M15.6: unit/mocked API tests.
6. M15.7: manual two-browser playback validation.

Schema/RPC migration work for Option A should be scheduled as an explicit approved sub-step before enabling Audius IDs in queue/playlist/playback paths.

## 11) Implemented M15.2 status (2026-12-09)

The approved Option A path is implemented locally, with these concrete differences
from the planning sketch:

- New migration: `supabase/migrations/20261209000000_audius_reference_tracks.sql`.
- Queue/playback RPC signatures stay `(room_id, expected_revision, track_id)`;
  provider is inferred from the catalog-key prefix (`audius:` -> Audius, otherwise
  Sample). This avoids client API churn during M15.
- Helpers: `ensure_track_reference(provider, catalog_key)`,
  `ensure_track_reference_for_key(catalog_key)`, and
  `track_provider_for_catalog_key(catalog_key)`. All are security-definer functions
  revoked from `public`, `anon`, and `authenticated`.
- Audius keys are validated as `^audius:[A-Za-z0-9]+$`. Malformed keys and
  provider/key mismatches raise `invalid_track`.
- `tracks` and `playlist_tracks` enforce provider-specific metadata shape: Sample
  requires real metadata, Audius requires all metadata columns to be `NULL`.
- `add_playlist_track` persists Audius reference-only rows; it never copies Audius
  metadata from a session cache back into the database.
- `list_room_reactable_tracks` and `list_recent_listening` left-join tracks and
  return nullable display metadata.
- Client modules: `audiusApi.ts`, `audiusSession.ts`, `audiusProvider.ts`,
  `useMusicTracks.ts`, and `playback/audiusAdapter.ts`. Audius metadata and signed
  stream URLs live only in module memory; stream URLs are resolved lazily on play.
- Queue and playlist panels expose Audius search. UI labels resolve through the
  provider/session cache and fall back to `"Audius track"` when metadata is not yet
  loaded.
- Sample Audio remains the default provider and deterministic test path.
- Verification passed: typecheck, lint, unit tests, build, formatting, database
  tests, and Playwright on rerun. The local Supabase migration was applied and
  recorded. Hosted Supabase was not touched.
- Still open: two-browser Audius playback validation, expired-URL retry/recovery,
  attribution polish, and legal/product clearance. Adapter unit tests cover lazy
  resolution, non-seekable seeking, and stale-load races.

## 12) Implemented M15.3 status (2026-12-10)

- `AudiusApiError` now carries a typed `code` and optional HTTP `status`; status
  mapping distinguishes unavailable, gated/region-restricted, rate-limited,
  network, server, invalid-response, and invalid-track failures.
- Session stream resolution returns `{ url, expiresAt }`, parses the signed URL
  timestamp, refreshes near-expiry URLs before playback, supports explicit
  `forceRefresh`, and guards cache writes by epoch/generation.
- Adapter tracks a per-track `streamExpiresAt`, refreshes within a 15-second margin,
  and retries media load/play failures once per track load.
- Autoplay rejection is classified as `autoplay blocked` and is not retried.
- A new track load or `destroy()` aborts obsolete metadata/stream resolution, and
  stale responses cannot replace a newer track.
- `shouldPlay` is preserved across source refresh so pausing during resolution does
  not restart audio when metadata arrives.
- Non-seekable streams continue to ignore seek requests without failing playback.
- Playback error UI maps Audius availability, gating, rate-limit, and autoplay
  errors to user-facing messages.
- Verification: typecheck, lint, unit tests (44 shared + 178 web), build,
  formatting, and Playwright 4/4 on rerun after the local Realtime cold-start flake.
  Two-browser Audius validation and legal/product review remain open.

## 13) Implemented M15.4 status (2026-12-10)

- Live two-browser Playwright validation passed in headless Chromium: both sessions
  loaded the same Audius track, play/pause and seek propagated, and a reload
  restored the track and playing state.
- Audius content nodes accept `cidstream` signatures for up to 48 hours
  (`go-openaudio` `serve_blob.go`), not the assumed 5 minutes. The client keeps a
  conservative 5-minute stream TTL; the live refresh test now waits past that TTL and
  verifies a new signed URL is requested instead of asserting server rejection.
- Added reusable `TrackSourceLink` attribution with safe external-link attributes
  across playback, shared queue, playlists, room reactions, Audius search, and
  recent listening. Links are omitted for Sample tracks and missing/unsafe source
  URLs.
- Verification: typecheck, lint, 44 shared + 181 web tests, build, format, default
  Playwright 4/4, live two-browser 1/1, and live client-TTL refresh 1/1. No hosted
  Supabase changes or production deployment were made.
- Still open: legal/product clearance before any production synchronized-listening
  claim.
