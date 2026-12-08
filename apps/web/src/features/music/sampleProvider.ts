import { SAMPLE_PROVIDER_ID, SAMPLE_TRACKS, sampleTrackToMusicTrack } from "@togethertune/shared";
import type { MusicTrack } from "@togethertune/shared";

import { SampleAudioAdapter } from "../playback/adapter";
import type { MusicProvider } from "./types";

const SAMPLE_CATALOG: readonly MusicTrack[] = SAMPLE_TRACKS.map(sampleTrackToMusicTrack);
const SAMPLE_CATALOG_BY_KEY = new Map(
  SAMPLE_CATALOG.map((track) => [track.catalogKey, track] as const),
);

export const sampleMusicProvider: MusicProvider = {
  id: SAMPLE_PROVIDER_ID,
  label: "Sample audio",
  browse: () => SAMPLE_CATALOG,
  resolveTrack: (catalogKey) => {
    if (!catalogKey) {
      return null;
    }
    return SAMPLE_CATALOG_BY_KEY.get(catalogKey) ?? null;
  },
  createPlaybackAdapter: () => new SampleAudioAdapter(),
};
