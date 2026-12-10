import type { MusicTrack } from "@togethertune/shared";

import type { PlaybackAdapter } from "../playback/adapter";

/**
 * A provider supplies catalog/search metadata and creates its playback adapter.
 * The synchronization layer only depends on this interface and MusicTrack.
 */
export interface MusicProvider {
  id: string;
  label: string;
  /** Tracks to show before a user searches. May be empty for API-only providers. */
  browse: () => readonly MusicTrack[];
  /** Resolve a catalog key to provider-neutral metadata, or null if unknown. */
  resolveTrack: (catalogKey: string | null | undefined) => MusicTrack | null;
  resolveTrackAsync?: (
    catalogKey: string | null | undefined,
    signal?: AbortSignal,
  ) => Promise<MusicTrack | null>;
  search?: (query: string, signal?: AbortSignal) => Promise<MusicTrack[]>;
  createPlaybackAdapter: () => PlaybackAdapter;
}
