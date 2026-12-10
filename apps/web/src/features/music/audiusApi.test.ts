import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AUDIUS_STREAM_URL_TTL_MS,
  AudiusApiError,
  audiusCatalogKey,
  audiusStreamExpiresAt,
  audiusTrackIdFromCatalogKey,
  audiusTrackToMusicTrack,
  fetchAudiusStreamUrl,
  fetchAudiusTrack,
  isAudiusCatalogKey,
  isAudiusStreamUrlFresh,
} from "./audiusApi";

const rawTrack = {
  id: "YmJWK",
  title: "Lofi mix",
  duration: 125,
  is_streamable: true,
  is_available: true,
  is_stream_gated: false,
  is_delete: false,
  permalink: "/artist/lofi-mix",
  user: { name: "Lofi Artist", handle: "lofi" },
  artwork: { "480x480": "https://img.example/480.jpg" },
};

describe("Audius API mapping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps streamable tracks to provider tracks", () => {
    expect(audiusTrackToMusicTrack(rawTrack)).toEqual({
      provider: "audius",
      catalogKey: "audius:YmJWK",
      title: "Lofi mix",
      artist: "Lofi Artist",
      durationMs: 125_000,
      artworkUrl: "https://img.example/480.jpg",
      sourceUrl: "https://audius.co/artist/lofi-mix",
    });
  });

  it("rejects unavailable, gated, and malformed tracks", () => {
    expect(audiusTrackToMusicTrack({ ...rawTrack, is_delete: true })).toBeNull();
    expect(audiusTrackToMusicTrack({ ...rawTrack, is_streamable: false })).toBeNull();
    expect(audiusTrackToMusicTrack({ ...rawTrack, is_stream_gated: true })).toBeNull();
    expect(audiusTrackToMusicTrack({ ...rawTrack, is_available: false })).toBeNull();
    expect(audiusTrackToMusicTrack({ ...rawTrack, duration: 0 })).toBeNull();
    expect(audiusTrackToMusicTrack({ ...rawTrack, id: "bad id" })).toBeNull();
    expect(audiusTrackToMusicTrack(null)).toBeNull();
  });

  it("round-trips catalog keys", () => {
    expect(audiusCatalogKey("YmJWK")).toBe("audius:YmJWK");
    expect(audiusTrackIdFromCatalogKey("audius:YmJWK")).toBe("YmJWK");
    expect(audiusTrackIdFromCatalogKey("sample-tone-440")).toBeNull();
    expect(isAudiusCatalogKey("audius:YmJWK")).toBe(true);
    expect(isAudiusCatalogKey("audius:bad id")).toBe(false);
    expect(() => audiusCatalogKey("bad id")).toThrow("Invalid Audius track id.");
    try {
      audiusCatalogKey("bad id");
    } catch (error) {
      expect(error).toBeInstanceOf(AudiusApiError);
      expect((error as AudiusApiError).code).toBe("invalid_track");
    }
  });

  it("derives signed stream freshness from the signature timestamp", () => {
    const signature = encodeURIComponent(
      JSON.stringify({ data: JSON.stringify({ timestamp: 1_000, trackId: "YmJWK" }) }),
    );
    const url = `https://creatornode.audius.co/tracks/stream?signature=${signature}`;

    expect(audiusStreamExpiresAt(url)).toBe(1_000 + AUDIUS_STREAM_URL_TTL_MS);
    expect(isAudiusStreamUrlFresh(url, 1_000)).toBe(true);
    expect(isAudiusStreamUrlFresh(url, 1_000 + AUDIUS_STREAM_URL_TTL_MS)).toBe(false);
    expect(audiusStreamExpiresAt("https://cdn.example/audio.mp3")).toBeNull();
    expect(audiusStreamExpiresAt("not a url")).toBeNull();
  });

  it.each([
    [403, "gated"],
    [404, "unavailable"],
    [410, "unavailable"],
    [451, "unavailable"],
    [429, "rate_limited"],
    [500, "server"],
    [502, "server"],
    [400, "request_failed"],
  ] as const)("classifies HTTP %i as %s", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status })));

    await expect(fetchAudiusTrack("YmJWK")).rejects.toMatchObject({
      name: "AudiusApiError",
      code,
      status,
    });
  });

  it("classifies network failures as retryable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(fetchAudiusTrack("YmJWK")).rejects.toMatchObject({
      name: "AudiusApiError",
      code: "network",
    });
  });

  it("passes abort errors through without wrapping them", async () => {
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abort));

    await expect(fetchAudiusStreamUrl("YmJWK")).rejects.toBe(abort);
  });
});
