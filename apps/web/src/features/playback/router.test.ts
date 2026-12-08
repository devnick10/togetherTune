import { describe, expect, it } from "vitest";

import type { MusicTrack } from "@togethertune/shared";

import type { PlaybackAdapter } from "./adapter";
import { ProviderPlaybackAdapter } from "./router";

function track(provider: string, catalogKey: string): MusicTrack {
  return {
    provider,
    catalogKey,
    title: catalogKey,
    artist: null,
    durationMs: 60_000,
    artworkUrl: null,
  };
}

function fakeAdapter(providerId: string, calls: string[]): PlaybackAdapter {
  let playing = false;
  let position = 0;
  return {
    loadTrack: (loaded) => calls.push(`load:${providerId}:${loaded.catalogKey}`),
    play: () => {
      playing = true;
      calls.push(`play:${providerId}`);
    },
    pause: () => {
      playing = false;
      calls.push(`pause:${providerId}`);
    },
    seek: (next) => {
      position = next;
      calls.push(`seek:${providerId}:${next}`);
    },
    getPositionMs: () => position,
    isPlaying: () => playing,
    setOnEnded: () => {},
    destroy: () => calls.push(`destroy:${providerId}`),
  };
}

describe("ProviderPlaybackAdapter", () => {
  it("creates one adapter per provider and delegates calls", () => {
    const calls: string[] = [];
    const router = new ProviderPlaybackAdapter((providerId) => {
      calls.push(`create:${providerId}`);
      return fakeAdapter(providerId, calls);
    });

    router.loadTrack(track("sample", "one"));
    router.play();
    router.seek(1_500);
    router.loadTrack(track("sample", "two"));

    expect(calls).toEqual([
      "create:sample",
      "load:sample:one",
      "play:sample",
      "seek:sample:1500",
      "load:sample:two",
    ]);
    expect(router.getPositionMs()).toBe(1_500);
    expect(router.isPlaying()).toBe(true);
  });

  it("pauses the previous provider when the track provider changes", () => {
    const calls: string[] = [];
    const router = new ProviderPlaybackAdapter((providerId) => fakeAdapter(providerId, calls));

    router.loadTrack(track("sample", "one"));
    router.play();
    router.loadTrack(track("spotify", "two"));

    expect(calls).toContain("pause:sample");
    expect(calls).toContain("load:spotify:two");
  });

  it("forwards ended callbacks to existing and future adapters", () => {
    const ended: Array<() => void> = [];
    const router = new ProviderPlaybackAdapter((providerId) => {
      const adapter = fakeAdapter(providerId, []);
      return {
        ...adapter,
        setOnEnded: (callback) => {
          ended.push(callback);
        },
      };
    });

    const callback = () => {};
    router.loadTrack(track("sample", "one"));
    router.setOnEnded(callback);
    router.loadTrack(track("spotify", "two"));

    expect(ended).toEqual([callback, callback]);
  });

  it("throws for unsupported providers and destroys all adapters", () => {
    const calls: string[] = [];
    const router = new ProviderPlaybackAdapter((providerId) =>
      providerId === "supported" ? fakeAdapter(providerId, calls) : null,
    );

    expect(() => router.loadTrack(track("missing", "one"))).toThrow("unsupported_provider");

    router.loadTrack(track("supported", "one"));
    router.destroy();
    expect(calls).toContain("destroy:supported");
  });
});
