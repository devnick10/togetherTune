import { describe, expect, it, vi } from "vitest";

import type { MusicTrack } from "@togethertune/shared";

import { AudiusAudioAdapter, type AudiusPlaybackSource } from "./audiusAdapter";

class FakeAudio {
  src = "";
  preload = "";
  currentTime = 0;
  paused = true;
  error: MediaError | null = null;
  seekable: TimeRanges = { length: 0 } as TimeRanges;
  private listeners = new Map<string, Set<() => void>>();

  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });

  pause = vi.fn(() => {
    this.paused = true;
  });

  load = vi.fn();

  removeAttribute = vi.fn((name: string) => {
    if (name === "src") {
      this.src = "";
    }
  });

  addEventListener = vi.fn((type: string, callback: () => void) => {
    const set = this.listeners.get(type) ?? new Set();
    set.add(callback);
    this.listeners.set(type, set);
  });

  removeEventListener = vi.fn((type: string, callback: () => void) => {
    this.listeners.get(type)?.delete(callback);
  });

  emit(type: string): void {
    for (const callback of this.listeners.get(type) ?? []) {
      callback();
    }
  }

  asElement(): HTMLAudioElement {
    return this as unknown as HTMLAudioElement;
  }
}

function audiusTrack(catalogKey: string): MusicTrack {
  return {
    provider: "audius",
    catalogKey,
    title: "Audius track",
    artist: null,
    durationMs: 12 * 60 * 60_000,
    artworkUrl: null,
  };
}

function source(
  catalogKey: string,
  streamUrl: string,
  streamExpiresAt = Date.now() + 60_000,
): AudiusPlaybackSource {
  return { track: { ...audiusTrack(catalogKey), title: "Resolved" }, streamUrl, streamExpiresAt };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AudiusAudioAdapter", () => {
  it("resolves the stream lazily on play", async () => {
    const audio = new FakeAudio();
    const resolvePlayback = vi.fn().mockResolvedValue(source("audius:one", "https://cdn/one"));
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback,
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    expect(resolvePlayback).not.toHaveBeenCalled();

    adapter.play();
    await flush();

    expect(resolvePlayback).toHaveBeenCalledWith("audius:one", {
      signal: expect.any(AbortSignal),
      forceRefresh: false,
    });
    expect(audio.src).toBe("https://cdn/one");
    expect(audio.load).toHaveBeenCalled();
  });

  it("refreshes an expired stream before using it", async () => {
    const audio = new FakeAudio();
    const resolvePlayback = vi
      .fn()
      .mockResolvedValueOnce(source("audius:one", "https://cdn/old", Date.now() - 1_000))
      .mockResolvedValueOnce(source("audius:one", "https://cdn/new"));
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback,
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    await flush();

    expect(resolvePlayback).toHaveBeenNthCalledWith(1, "audius:one", {
      signal: expect.any(AbortSignal),
      forceRefresh: false,
    });
    expect(resolvePlayback).toHaveBeenNthCalledWith(2, "audius:one", {
      signal: expect.any(AbortSignal),
      forceRefresh: true,
    });
    expect(audio.src).toBe("https://cdn/new");
  });

  it("retries a failed stream only once per track load", async () => {
    const audio = new FakeAudio();
    const onError = vi.fn();
    const resolvePlayback = vi.fn().mockResolvedValue(source("audius:one", "https://cdn/one"));
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback,
    });
    adapter.setOnError(onError);

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    await flush();
    audio.emit("loadedmetadata");
    audio.emit("error");
    await flush();

    expect(resolvePlayback).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();

    audio.emit("error");
    await flush();

    expect(resolvePlayback).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("does not refresh the stream when autoplay is blocked", async () => {
    const audio = new FakeAudio();
    audio.play.mockRejectedValueOnce(
      Object.assign(new Error("blocked"), { name: "NotAllowedError" }),
    );
    const onError = vi.fn();
    const resolvePlayback = vi.fn().mockResolvedValue(source("audius:one", "https://cdn/one"));
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback,
    });
    adapter.setOnError(onError);

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    await flush();
    audio.emit("loadedmetadata");
    await flush();

    expect(resolvePlayback).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]?.message).toBe("autoplay blocked");
  });

  it("does not start playback when paused while a refresh is pending", async () => {
    const audio = new FakeAudio();
    let resolveSource: (value: AudiusPlaybackSource) => void = () => {};
    const pending = new Promise<AudiusPlaybackSource>((resolve) => {
      resolveSource = resolve;
    });
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback: vi.fn().mockReturnValue(pending),
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    adapter.pause();
    resolveSource(source("audius:one", "https://cdn/one"));
    await flush();
    audio.emit("loadedmetadata");

    expect(audio.play).not.toHaveBeenCalled();

    adapter.play();
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it("ignores seek when the stream is non-seekable", () => {
    const audio = new FakeAudio();
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback: vi.fn().mockResolvedValue(source("audius:one", "https://cdn/one")),
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    audio.emit("loadedmetadata");
    adapter.seek(5_000);

    expect(audio.currentTime).toBe(0);
  });

  it("aborts obsolete resolution when a newer track loads or the adapter is destroyed", () => {
    const audio = new FakeAudio();
    const signals: AbortSignal[] = [];
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback: vi.fn((_catalogKey, options) => {
        if (options?.signal) {
          signals.push(options.signal);
        }
        return new Promise<AudiusPlaybackSource>(() => {});
      }),
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    const first = signals[0];

    adapter.loadTrack(audiusTrack("audius:two"));
    expect(first?.aborted).toBe(true);

    adapter.play();
    const second = signals[1];
    adapter.destroy();
    expect(second?.aborted).toBe(true);
  });

  it("ignores a stale stream response after another track loads", async () => {
    const audio = new FakeAudio();
    let resolveFirst: (value: AudiusPlaybackSource) => void = () => {};
    const first = new Promise<AudiusPlaybackSource>((resolve) => {
      resolveFirst = resolve;
    });
    const resolvePlayback = vi
      .fn()
      .mockImplementationOnce(() => first)
      .mockResolvedValueOnce(source("audius:two", "https://cdn/two"));
    const adapter = new AudiusAudioAdapter({
      createAudio: () => audio.asElement(),
      resolvePlayback,
    });

    adapter.loadTrack(audiusTrack("audius:one"));
    adapter.play();
    adapter.loadTrack(audiusTrack("audius:two"));
    adapter.play();
    await flush();

    expect(audio.src).toBe("https://cdn/two");
    resolveFirst(source("audius:one", "https://cdn/one"));
    await flush();
    expect(audio.src).toBe("https://cdn/two");
  });
});
