import { describe, expect, it } from "vitest";

import {
  SAMPLE_PROVIDER_ID,
  SAMPLE_TRACKS,
  getSampleTrack,
  sampleTrackToMusicTrack,
} from "./sample-tracks";

describe("sample tracks", () => {
  it("looks up sample tracks by id", () => {
    expect(getSampleTrack("sample-tone-440")?.name).toBe("Middle tone (440 Hz)");
    expect(getSampleTrack("missing")).toBeNull();
    expect(getSampleTrack(null)).toBeNull();
  });

  it("maps a sample track to provider-neutral metadata", () => {
    const sample = SAMPLE_TRACKS[0]!;
    expect(sampleTrackToMusicTrack(sample)).toEqual({
      provider: SAMPLE_PROVIDER_ID,
      catalogKey: sample.id,
      title: sample.name,
      artist: null,
      durationMs: sample.durationMs,
      artworkUrl: null,
    });
  });
});
