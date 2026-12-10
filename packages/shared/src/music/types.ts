/**
 * Provider-neutral track metadata used by search, playlists, queues, and
 * playback UI. Provider-specific adapters keep their own richer track types and
 * expose this shape at the boundary.
 */
export interface MusicTrack {
  /** Provider identifier, e.g. "sample", "spotify", or "youtube". */
  provider: string;
  /** Provider-unique track key stored in the tracks catalog. */
  catalogKey: string;
  title: string;
  artist: string | null;
  durationMs: number;
  artworkUrl: string | null;
  sourceUrl?: string | null;
}
