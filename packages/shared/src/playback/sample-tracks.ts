import type { MusicTrack } from "../music/types";

export type SampleTrack = {
  id: string;
  name: string;
  frequencyHz: number;
  durationMs: number;
};

export const SAMPLE_PROVIDER_ID = "sample";

export const MAX_PLAYBACK_POSITION_MS = 43_200_000;

export const SAMPLE_TRACKS: readonly SampleTrack[] = [
  { id: "sample-tone-220", name: "Deep tone (220 Hz)", frequencyHz: 220, durationMs: 120_000 },
  { id: "sample-tone-440", name: "Middle tone (440 Hz)", frequencyHz: 440, durationMs: 120_000 },
  { id: "sample-tone-660", name: "Bright tone (660 Hz)", frequencyHz: 660, durationMs: 120_000 },
];

export function getSampleTrack(trackId: string | null | undefined): SampleTrack | null {
  if (!trackId) {
    return null;
  }
  return SAMPLE_TRACKS.find((track) => track.id === trackId) ?? null;
}

export function sampleTrackToMusicTrack(track: SampleTrack): MusicTrack {
  return {
    provider: SAMPLE_PROVIDER_ID,
    catalogKey: track.id,
    title: track.name,
    artist: null,
    durationMs: track.durationMs,
    artworkUrl: null,
  };
}
