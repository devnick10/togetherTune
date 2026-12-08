# Music provider comparison and Milestone 11 decision

Status: **Research complete; conditional go for Audius with Jamendo as a fallback.**
Date checked: **2026-12-08** (sources were reviewed on this date).
Scope: free, full-track, two-listener synchronized listening. This is a product and
technical feasibility document, not legal advice.

## Executive summary

- **No well-known mainstream service provides free, full-track playback through an
  official API for two listeners on a free account.** Spotify, Apple Music, and
  Deezer require a paid account for full playback. SoundCloud requires a paid
  Artist Pro subscription to register an API app and its terms restrict
  alternative on-demand services. YouTube offers free official embedding but not an
  audio-only API, injects ads it prohibits blocking, requires a visible player, and
  does not grant a clear synchronized-listening permission.
- **Audius is the strongest candidate.** Its Open Music License (OML) expressly
  grants music-player applications a royalty-free right to stream, publicly perform,
  and transmit API-enabled tracks. Its REST API supports search and full-track
  streaming, read-only access works without a listener account, and the free API
  plan is documented as `10 requests/second` and `500,000 requests/month`. A small
  technical proof of concept succeeded without credentials: search, stream
  resolution, CORS, and HTTP range streaming all worked on the tested track.
- **Jamendo is a viable fallback for a non-commercial app.** The API exposes a
  large catalog of streamable tracks, with a free non-commercial allowance of
  `35,000 requests/month`, but use is non-commercial only, every track carries its
  own Creative Commons terms, and the app must credit Jamendo and the artist and
  link back to each track. No offline cache is allowed.
- **Synchronized listening is not named in either provider's terms.** For Audius,
  the OML's broad music-player streaming and public-performance grant provides a
  defensible basis for two independent authenticated streams coordinated by room
  state. This is not a single shared stream or rebroadcast. Before production,
  obtain a legal review and keep the playback model clearly within the official
  API and player boundaries.
- **Decision:** Conditional **go** for Audius as the primary provider, with Jamendo
  as a fallback. Keep provider-neutral playlists and queue work moving, but do not
  persist provider audio, do not proxy or extract streams, and do not promise free
  full-track playback in the product until the integration and two-user tests pass.

## Requirements used for the comparison

The intended use is a private, two-person room. Both people independently stream the
same track at approximately the same time. The app does not proxy audio, restream
one audio source to multiple listeners, extract audio from a video player, bypass
DRM, block ads, or download tracks for offline use.

A candidate must satisfy all of the following to be a primary provider:

1. An official API or official player supports catalog search and full-track
   playback.
2. Neither listener needs a paid subscription.
3. The provider's terms permit a free, non-commercial social listening app.
4. The playback method is stable enough for pause, seek, track change, and
   position synchronization.
5. The integration can respect attribution, geographic, gating, and caching rules.

## Summary matrix

| Candidate                   | Official API                               | Full tracks free                        | Official playback                              | Ads                                  | Paid account required                      | Free-tier limits                      | Synchronized use                                                             | Verdict                 |
| --------------------------- | ------------------------------------------ | --------------------------------------- | ---------------------------------------------- | ------------------------------------ | ------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------- | ----------------------- |
| **Audius**                  | Yes                                        | Yes                                     | REST stream endpoint; standard audio element   | None observed on API stream          | No                                         | 10 req/s; 500k req/month              | Not named; OML grants music-player streaming/public performance; no sync ban | **Conditional primary** |
| **Jamendo**                 | Yes                                        | Yes, for non-commercial use             | Stream URL from API; standard audio element    | None now; provider may add           | No                                         | 35k req/month                         | Not named; non-commercial streaming allowed; no sync ban                     | **Fallback**            |
| **Spotify**                 | Yes                                        | No; full playback needs Premium         | Web Playback SDK / Connect                     | Not applicable for Premium streaming | Yes, listener Premium                      | Dev mode: owner Premium, 5 users      | Explicitly prohibited simultaneous listeners                                 | **No-go**               |
| **YouTube / YouTube Music** | YouTube Data API; no official YT Music API | Free but ad-supported                   | Visible IFrame player                          | Yes; cannot block                    | No                                         | 100 searches/day + 10k units/day      | Not clearly permitted; visible player and ads make sync unreliable           | **No-go**               |
| **Deezer**                  | Yes                                        | No; API is 30s extracts                 | Widget only for full playback                  | Not applicable                       | Premium for full tracks                    | Approval-based; quotas                | No on-demand service; API previews only                                      | **No-go**               |
| **Apple Music**             | Yes                                        | No; catalog playback needs subscription | MusicKit                                       | Not applicable                       | Apple Developer + Apple Music subscription | No free full-track tier               | No free solution                                                             | **No-go**               |
| **SoundCloud**              | Yes, but API app needs Artist Pro          | Restricted                              | Official widget or stream URLs for some tracks | Varies                               | Artist Pro to register app                 | ~100 req/min; 1,500 play requests/24h | Terms restrict alternative on-demand services                                | **No-go**               |
| **Bandcamp**                | Seller/fulfillment API only                | No public catalog API                   | No official public playback API                | N/A                                  | Seller/label account                       | N/A                                   | No                                                                           | **No-go**               |
| **Free Music Archive**      | API shut down                              | No approved app API                     | Hotlinking prohibited                          | N/A                                  | N/A                                        | N/A                                   | No                                                                           | **No-go**               |
| **Internet Archive**        | Metadata/search APIs                       | Rights vary by item                     | Direct file URLs; embed player                 | No                                   | No                                         | No general guarantee                  | Rights are uploader-declared and unverified                                  | **No-go for core**      |

## Candidate details

### Audius

**Official resources**

- API reference: <https://docs.audius.co/api/>
- API plans: <https://api.audius.co/plans>
- API Terms, last updated 2 July 2025: <https://audius.co/documents/ApiTerms.pdf>
- Open Music License, last updated 2 July 2025:
  <https://openaudiofoundation.org/open-music-license.pdf>
- Open Music License reference:
  <https://docs.openaudio.org/reference/open-music-license/>
- Terms of Use, last updated 5 October 2025:
  <https://audius.co/documents/TermsOfUse.pdf>
- Release editing and API streaming toggle:
  <https://help.audius.co/product/editing-your-release>

**What the official terms say**

- The OML defines applications that play audio on the Audius Protocol as "Music
  Players." Section 1.2 grants Music Players a worldwide, non-exclusive,
  royalty-free, perpetual, irrevocable license, with the right to sublicense, to
  reproduce, publicly perform, distribute, transmit, stream, and otherwise use the
  licensed material in connection with the Music Player's services.
- The API Terms permit apps that access and use Audius content through the official
  API. They prohibit bypassing restrictions, extracting data by scraping, and using
  the API for benchmarking or competitive monitoring. They also limit caching to
  session-based caching necessary for the app during that session.
- Audius tracks are API-accessible by default unless the creator disables "Disallow
  Streaming via the API." Creators can choose All Rights Reserved, Creative Commons,
  or other settings, and access can be free, premium, special access, or coin-gated.
- Audius listener terms describe personal, non-commercial use. This product is free
  and non-commercial, and each listener streams independently through the official
  API.

**Technical fit**

- Read-only endpoints generally work without credentials. An API key is optional
  for higher limits; the API key is documented as safe for client-side use. The
  bearer token is backend-only and must never be exposed in the browser.
- Free plan: `10 requests/second`, `500,000 requests/month`. This is sufficient for
  a two-person app if metadata requests are not wasteful.
- The stream endpoint returns a redirect to an audio content node or, with
  `no_redirect=true`, a JSON URL. The POC used the JSON URL and fetched the stream
  with a standard `Range` request.
- The POC observed `access-control-allow-origin: *` and `audio/mpeg` on the tested
  stream. One tested track returned `206 Partial Content` with
  `accept-ranges: bytes`, so seeking is possible on that content node. A separate
  earlier test of another track returned `200` and ignored the Range request, so
  range behavior is not uniform across content nodes and must be validated again in
  Milestone 16.

**Risks and constraints**

- **Caching:** The conservative reading of the API Terms is that only session
  caching is allowed. Do not persist downloaded audio. For shared playlists, prefer
  stable provider/catalog IDs and re-resolve metadata at session time. Persistent
  metadata snapshots need a legal review before Milestone 12 commits to them.
- **Track availability:** Search results can include gated, premium, or
  creator-restricted tracks. The integration must filter to `is_streamable` and
  non-gated tracks, handle unavailable tracks, and never bypass access controls.
- **Creator settings:** A track can be API-accessible today and removed or
  restricted later. The UI must handle failed resolution and unavailable tracks.
- **No explicit synchronization clause:** The OML grants the streaming and public
  performance rights, and the API Terms do not prohibit a music player. The app does
  not restream one source to both listeners; it coordinates two independent
  official streams. Legal review is still recommended because the terms do not use
  the word "synchronized."
- **Attribution:** The OML requires attribution for commercial use. This app is
  free, but showing artist, track, and Audius source is still recommended and
  should be part of the UI.

### Jamendo

**Official resources**

- API documentation: <https://developer.jamendo.com/v3.0>
- API Terms, last modified 17 September 2013:
  <https://devportal.jamendo.com/api_terms_of_use>
- Tracks endpoint: <https://developer.jamendo.com/v3.0/tracks>
- File/stream endpoint: <https://developer.jamendo.com/v3.0/tracks/file>

**What the official terms say**

- The API is free for non-commercial use. Commercial use requires a separate quote.
  The free non-commercial plan is documented as up to `35,000 API requests/month`.
- API tracks are published under Creative Commons licenses. The developer must
  comply with the license on each track, credit the artist, credit Jamendo as the
  provider, and provide a direct backlink to the track's Jamendo page.
- Applications must not be designed to cache content or offer offline access.
  Caching is allowed only as reasonably necessary to operate the app. The app must
  not replicate the overall Jamendo experience or use confusingly similar branding.
- The tracks endpoint returns stream (`audio`) and download (`audiodownload`) URLs.
  Download availability is controlled by `audiodownload_allowed`; the app does not
  need downloads and should not expose them.

**Technical fit**

- A developer account and `client_id` are required. Listeners do not need accounts.
  No Jamendo POC was run because no developer `client_id` is available; this
  assessment is based on Jamendo's official API documentation and terms.
- The API exposes full catalog search and stream URLs. A standard audio element can
  play the stream URL. The stream endpoint supports an `action=stream` parameter.
- The 35,000 requests/month allowance is workable for a small two-person app, but
  the app should cache metadata only as allowed and avoid unnecessary polling.
- The app must display per-track Creative Commons attribution and link back to the
  Jamendo track page. Some tracks are non-commercial or no-derivatives; those
  restrictions must be honored.

**Risks and constraints**

- Non-commercial only. If TogetherTune ever adds ads, subscriptions, or other
  monetization, the free API plan is no longer appropriate.
- No offline or indefinite caching. Shared playlist metadata snapshots may need to
  be limited to IDs and re-resolved at session time.
- The "must not replicate the overall experience" clause creates some product-design
  risk. A shared listening room is a distinct experience, but this should be
  reviewed before choosing Jamendo as the primary provider.
- Every track has a different license. Filtering and attribution must be implemented
  per track, not assumed globally.

### Spotify

Spotify is not a free full-track solution:

- The Developer Policy prohibits non-interactive webcasting and gives the example
  "an application which plays content from a single source to several simultaneous
  listeners": <https://developer.spotify.com/policy>.
- The Web Playback SDK requires a Spotify Premium account:
  <https://developer.spotify.com/documentation/web-playback-sdk>.
- Development mode requires the app owner to have Premium and is limited to five
  authenticated users: <https://developer.spotify.com/documentation/web-api/concepts/quota-modes>.
- Preview clips and widgets do not satisfy the full-track requirement.

Verdict: **No-go** as the free foundation. Spotify could only be an optional
catalog/preview feature for users who already have Premium, and that is outside the
core experience.

### YouTube and YouTube Music

- There is no official YouTube Music catalog/playback API. The official YouTube Data
  API provides metadata/search but playback is through the YouTube IFrame Player.
- The official quota is 100 `search.list` calls per day plus 10,000 units/day for
  most other methods:
  <https://developers.google.com/youtube/data/determine_quota_cost>.
- The IFrame player is visible and video-based. YouTube's policies prohibit
  modifying, blocking, or replacing ads and prohibit isolating audio or using a
  background player:
  <https://developers.google.com/youtube/terms/developer-policies>.
- Autoplay must follow visibility rules, and a page cannot have more than one
  automatically playing YouTube player:
  <https://developers.google.com/youtube/terms/required-minimum-functionality>.
- Ads and video playback make synchronized listening unreliable. The policies do
  not provide a clear permission for a synchronized social-listening product, and
  blocking ads or hiding the video is prohibited.

Verdict: **No-go** as the primary free full-track provider. It is not an audio-only
API and its playback integrity rules conflict with the intended experience.

### Deezer

- The API only provides 30-second extracts for unlogged and freemium users; full
  playback requires a Premium account:
  <https://developers.deezer.com/guidelines>.
- The developer terms prohibit using the API to create an on-demand streaming
  service and restrict sound recordings to the Deezer Widget:
  <https://developers.deezer.com/termsofuse>.
- Full-length stream URLs must not be exposed to end users.

Verdict: **No-go**.

### Apple Music

- Apple Music API access requires an Apple Developer Program membership and signed
  developer tokens: <https://developer.apple.com/documentation/applemusicapi>.
- MusicKit requires an Apple Music subscription for catalog playback. Without a
  subscription, the app can only access purchased or synced library content:
  <https://developer.apple.com/musickit/>.

Verdict: **No-go** for a free two-listener solution.

### SoundCloud

- Registering an API app requires a SoundCloud Artist Pro subscription:
  <https://developers.soundcloud.com/docs/api/register-app>.
- The API terms prohibit creating an alternative on-demand listening service that
  aggregates and streams user content, and restrict synchronization with other
  works: <https://developers.soundcloud.com/docs/api/terms-of-use.html>.
- Rate limits are roughly 100 requests/minute generally and 1,500 playback requests
  per 24 hours: <https://developers.soundcloud.com/docs/api/rate-limits>.

Verdict: **No-go**.

### Bandcamp

- The official Bandcamp API is for labels, artists, and merchandise fulfillment
  partners. It provides account, sales, and merch endpoints, not public catalog
  search or public playback: <https://bandcamp.com/developer>.

Verdict: **No-go**.

### Free Music Archive

- The FMA API was shut down due to server load, and FMA prohibits hotlinking audio
  hosted on its servers: <https://freemusicarchive.org/app-developers>.
- The terms prohibit deep links to audio files and automated data mining:
  <https://freemusicarchive.org/terms_of_use>.

Verdict: **No-go** for an automated catalog integration.

### Internet Archive

- The Internet Archive provides metadata/search APIs and direct audio files, but it
  does not guarantee copyright status. Rights are often uploader-declared and may be
  unknown: <https://help.archive.org/help/rights/>.
- Its APIs are useful for public-domain or explicitly licensed collections, but it
  is not a mainstream licensed music catalog and cannot support a broad free
  full-track product without per-item rights validation:
  <https://archive.org/developers/index-apis.html>.

Verdict: **No-go for core**. It could be a source for a small, hand-curated
public-domain/CC collection in the future, with per-item review.

## Technical proof of concept

A small, non-product POC was added at `scripts/provider-poc/audius.mjs`. It only
calls the official API, resolves an official stream URL, and reads the first chunk.
It does not download, store, proxy, rebroadcast, or modify audio.

Command:

```sh
node scripts/provider-poc/audius.mjs
```

Actual result on 2026-12-08:

- Search: HTTP `200`, 10 results.
- Selected track: `Ambient Snow`, 509 seconds, streamable, not stream-gated.
- Stream: HTTP `206 Partial Content`.
- Content type: `audio/mpeg`.
- Content range: `bytes 0-1023/20345607`.
- CORS: `access-control-allow-origin: *`.
- First chunk: 984 bytes, then the reader was cancelled.
- No API key or listener account was used.

This confirms that the official search and stream path works from a Node client and
that at least one content node supports seeking. It does **not** prove audible
playback in two browsers, autoplay behavior after a remote room command, long-term
provider stability, or consistent Range support across all content nodes. Those are
Milestone 16 tests.

## Decision

**Conditional go for Audius as the primary provider.**

Conditions before Milestone 15 integration:

1. Legal review confirms that the OML/API Terms cover a free, private, two-person
   synchronized room using two independent official streams.
2. The app filters to API-enabled, streamable, non-gated tracks and handles
   unavailable or restricted tracks.
3. The app never downloads, proxies, extracts, caches beyond the provider's rules,
   blocks ads, or bypasses gating.
4. The UI provides artist/track/source attribution and a link to the provider page.
5. The app implements an explicit user gesture or "enable audio" step for autoplay
   restrictions.
6. Milestone 16 validates seeking, end-of-track, reconnect, and drift across content
   nodes.

**Fallback:** Jamendo for a non-commercial build, if Audius integration fails or its
terms are not acceptable. Jamendo requires per-track CC compliance, artist and
Jamendo attribution, track backlinks, no offline caching, and a maximum of 35,000
requests/month.

**No-go for the core free experience:** Spotify, YouTube/YouTube Music, Deezer,
Apple Music, SoundCloud, Bandcamp, Free Music Archive, and Internet Archive.

## Open questions

- Does Audius consider persistent playlist metadata (track ID, title, artist,
  artwork URL) to be session-only cache under its API Terms? The conservative
  approach is to persist stable IDs and re-resolve metadata, or obtain written
  clarification.
- Does Jamendo consider a room playlist metadata snapshot to be prohibited caching,
  or "reasonably necessary" caching? The conservative approach is the same.
- Can both providers maintain sufficiently aligned playback when each client starts
  its own stream after a remote play command? This is a Milestone 16 measurement,
  not a Milestone 11 conclusion.
- Are there geographic restrictions on specific Audius or Jamendo tracks that require
  an unavailable-track UI? The integration must handle provider errors and track
  unavailability.

## Sources checked

| Source                              | URL                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------- |
| Audius API reference                | <https://docs.audius.co/api/>                                                |
| Audius API plans                    | <https://api.audius.co/plans>                                                |
| Audius API Terms                    | <https://audius.co/documents/ApiTerms.pdf>                                   |
| Audius Open Music License           | <https://openaudiofoundation.org/open-music-license.pdf>                     |
| Audius OML reference                | <https://docs.openaudio.org/reference/open-music-license/>                   |
| Audius Terms of Use                 | <https://audius.co/documents/TermsOfUse.pdf>                                 |
| Audius release editing / API toggle | <https://help.audius.co/product/editing-your-release>                        |
| Audius terms update announcement    | <https://blog.audius.co/posts/audius-terms-of-service-update>                |
| Jamendo API                         | <https://developer.jamendo.com/v3.0>                                         |
| Jamendo API Terms                   | <https://devportal.jamendo.com/api_terms_of_use>                             |
| Jamendo tracks endpoint             | <https://developer.jamendo.com/v3.0/tracks>                                  |
| Jamendo stream/file endpoint        | <https://developer.jamendo.com/v3.0/tracks/file>                             |
| Spotify Developer Policy            | <https://developer.spotify.com/policy>                                       |
| Spotify Web Playback SDK            | <https://developer.spotify.com/documentation/web-playback-sdk>               |
| Spotify quota modes                 | <https://developer.spotify.com/documentation/web-api/concepts/quota-modes>   |
| YouTube Developer Policies          | <https://developers.google.com/youtube/terms/developer-policies>             |
| YouTube quota calculator            | <https://developers.google.com/youtube/data/determine_quota_cost>            |
| YouTube minimum functionality       | <https://developers.google.com/youtube/terms/required-minimum-functionality> |
| Deezer developer guidelines         | <https://developers.deezer.com/guidelines>                                   |
| Deezer developer terms              | <https://developers.deezer.com/termsofuse>                                   |
| Apple Music API                     | <https://developer.apple.com/documentation/applemusicapi>                    |
| Apple MusicKit                      | <https://developer.apple.com/musickit/>                                      |
| SoundCloud API terms                | <https://developers.soundcloud.com/docs/api/terms-of-use.html>               |
| SoundCloud app registration         | <https://developers.soundcloud.com/docs/api/register-app>                    |
| SoundCloud rate limits              | <https://developers.soundcloud.com/docs/api/rate-limits>                     |
| Bandcamp API                        | <https://bandcamp.com/developer>                                             |
| Free Music Archive app developers   | <https://freemusicarchive.org/app-developers>                                |
| Free Music Archive terms            | <https://freemusicarchive.org/terms_of_use>                                  |
| Internet Archive rights             | <https://help.archive.org/help/rights/>                                      |
| Internet Archive APIs               | <https://archive.org/developers/index-apis.html>                             |
