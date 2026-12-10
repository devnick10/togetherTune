import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_PLAYBACK_POSITION_MS } from "@togethertune/shared";

import {
  audiusPlaceholderTrack,
  clearAudiusSessionCache,
  getAudiusStream,
  prepareAudiusPlayback,
  primeAudiusTrack,
  resolveAudiusTrack,
  resolveAudiusTrackSync,
} from "./audiusSession";

const rawTrack = {
  id: "YmJWK",
  title: "Lofi mix",
  duration: 125,
  is_streamable: true,
  is_available: true,
  is_stream_gated: false,
  is_delete: false,
  permalink: "/artist/lofi-mix",
  user: { name: "Lofi Artist" },
  artwork: { "480x480": "https://img.example/480.jpg" },
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Audius session", () => {
  beforeEach(() => {
    clearAudiusSessionCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAudiusSessionCache();
  });

  it("returns placeholders synchronously without fetching", () => {
    const placeholder = resolveAudiusTrackSync("audius:YmJWK");
    expect(placeholder).toMatchObject({
      provider: "audius",
      catalogKey: "audius:YmJWK",
      title: "Audius track",
      durationMs: MAX_PLAYBACK_POSITION_MS,
    });
    expect(resolveAudiusTrackSync("sample-tone-440")).toBeNull();
    expect(resolveAudiusTrackSync("audius:bad id")).toBeNull();
  });

  it("fetches metadata once and caches it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: rawTrack }));
    vi.stubGlobal("fetch", fetchMock);

    const first = await resolveAudiusTrack("audius:YmJWK");
    expect(first).toMatchObject({
      catalogKey: "audius:YmJWK",
      title: "Lofi mix",
      artist: "Lofi Artist",
      durationMs: 125_000,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v1/tracks/YmJWK");
    expect(resolveAudiusTrackSync("audius:YmJWK")?.title).toBe("Lofi mix");

    await resolveAudiusTrack("audius:YmJWK");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not cache placeholders and still resolves real metadata", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: rawTrack }));
    vi.stubGlobal("fetch", fetchMock);

    primeAudiusTrack(audiusPlaceholderTrack("audius:YmJWK"));
    const track = await resolveAudiusTrack("audius:YmJWK");

    expect(track?.title).toBe("Lofi mix");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("prepares a stream URL and reuses the cached stream", async () => {
    const streamUrl = "https://creatornode.audius.co/tracks/stream?signature=abc";
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/stream")) {
        return Promise.resolve(jsonResponse({ data: streamUrl }));
      }
      return Promise.resolve(jsonResponse({ data: rawTrack }));
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(prepareAudiusPlayback("audius:YmJWK")).resolves.toMatchObject({
      streamUrl,
      track: { title: "Lofi mix" },
    });
    await prepareAudiusPlayback("audius:YmJWK");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes an expired signed stream URL instead of reusing it", async () => {
    const oldSignature = encodeURIComponent(
      JSON.stringify({ data: JSON.stringify({ timestamp: 1_000, trackId: "YmJWK" }) }),
    );
    const newSignature = encodeURIComponent(
      JSON.stringify({
        data: JSON.stringify({ timestamp: Date.now(), trackId: "YmJWK" }),
      }),
    );
    let streamCalls = 0;
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      if (String(input).includes("/stream")) {
        streamCalls += 1;
        const signature = streamCalls === 1 ? oldSignature : newSignature;
        return Promise.resolve(
          jsonResponse({ data: `https://creatornode.audius.co/stream?signature=${signature}` }),
        );
      }
      return Promise.resolve(jsonResponse({ data: rawTrack }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await getAudiusStream("audius:YmJWK");
    const second = await getAudiusStream("audius:YmJWK");

    expect(first.url).toContain(oldSignature);
    expect(second.url).toContain(newSignature);
    expect(streamCalls).toBe(2);
  });

  it("forces a fresh stream URL when requested", async () => {
    let streamCalls = 0;
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      if (String(input).includes("/stream")) {
        streamCalls += 1;
        return Promise.resolve(
          jsonResponse({ data: `https://creatornode.audius.co/stream?v=${streamCalls}` }),
        );
      }
      return Promise.resolve(jsonResponse({ data: rawTrack }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await getAudiusStream("audius:YmJWK");
    const second = await getAudiusStream("audius:YmJWK", { forceRefresh: true });

    expect(first.url).not.toBe(second.url);
    expect(streamCalls).toBe(2);
  });

  it("dedupes concurrent stream requests", async () => {
    primeAudiusTrack({
      provider: "audius",
      catalogKey: "audius:YmJWK",
      title: "Lofi mix",
      artist: "Lofi Artist",
      durationMs: 125_000,
      artworkUrl: null,
      sourceUrl: null,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: "https://creatornode.audius.co/stream?x=1" }));
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([
      getAudiusStream("audius:YmJWK"),
      getAudiusStream("audius:YmJWK"),
    ]);

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not let a stale in-flight stream overwrite a forced refresh", async () => {
    primeAudiusTrack({
      provider: "audius",
      catalogKey: "audius:YmJWK",
      title: "Lofi mix",
      artist: "Lofi Artist",
      durationMs: 125_000,
      artworkUrl: null,
      sourceUrl: null,
    });
    let resolveFirst: (value: Response) => void = () => {};
    const firstResponse = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstResponse)
      .mockResolvedValueOnce(
        jsonResponse({ data: "https://creatornode.audius.co/stream?fresh=1" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const stale = getAudiusStream("audius:YmJWK");
    const fresh = await getAudiusStream("audius:YmJWK", { forceRefresh: true });
    resolveFirst(jsonResponse({ data: "https://creatornode.audius.co/stream?stale=1" }));
    await stale;

    const cached = await getAudiusStream("audius:YmJWK");
    expect(fresh.url).toContain("fresh=1");
    expect(cached.url).toBe(fresh.url);
  });
});
