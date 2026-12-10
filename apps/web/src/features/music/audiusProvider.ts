import type { MusicTrack } from "@togethertune/shared";

import { AudiusAudioAdapter } from "../playback/audiusAdapter";
import { AUDIUS_PROVIDER_ID, searchAudiusTracks } from "./audiusApi";
import { primeAudiusTrack, resolveAudiusTrack, resolveAudiusTrackSync } from "./audiusSession";
import type { MusicProvider } from "./types";

export const audiusMusicProvider: MusicProvider = {
  id: AUDIUS_PROVIDER_ID,
  label: "Audius",
  browse: () => [],
  resolveTrack: resolveAudiusTrackSync,
  resolveTrackAsync: resolveAudiusTrack,
  search: async (query, signal) => {
    const tracks: MusicTrack[] = await searchAudiusTracks(query, { signal });
    for (const track of tracks) {
      primeAudiusTrack(track);
    }
    return tracks;
  },
  createPlaybackAdapter: () => new AudiusAudioAdapter(),
};
