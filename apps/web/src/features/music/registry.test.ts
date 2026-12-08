import { describe, expect, it } from "vitest";

import {
  getDefaultMusicProvider,
  getMusicProvider,
  getProviderForTrack,
  listMusicProviders,
  resolveMusicTrack,
} from "./registry";

describe("music provider registry", () => {
  it("exposes the sample provider by default", () => {
    const provider = getDefaultMusicProvider();
    expect(provider.id).toBe("sample");
    expect(listMusicProviders()).toContain(provider);
    expect(getMusicProvider(provider.id)).toBe(provider);
    expect(getMusicProvider("missing")).toBeNull();
  });

  it("resolves catalog keys and their provider", () => {
    const track = resolveMusicTrack("sample-tone-440");
    expect(track).toMatchObject({
      provider: "sample",
      catalogKey: "sample-tone-440",
      title: "Middle tone (440 Hz)",
    });
    expect(track ? getProviderForTrack(track)?.id : null).toBe("sample");
    expect(resolveMusicTrack("missing")).toBeNull();
    expect(resolveMusicTrack(null)).toBeNull();
  });

  it("browses the provider catalog", () => {
    expect(getDefaultMusicProvider().browse()).toHaveLength(3);
  });
});
