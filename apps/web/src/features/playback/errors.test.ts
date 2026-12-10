import { describe, expect, it } from "vitest";

import { GENERIC_PLAYBACK_ERROR, getPlaybackErrorMessage } from "./errors";

describe("getPlaybackErrorMessage", () => {
  it("maps revision conflicts to a resync hint", () => {
    expect(getPlaybackErrorMessage("revision_conflict")).toContain("another window");
  });

  it("maps underscore messages (PostgREST style) too", () => {
    expect(getPlaybackErrorMessage("room_not_active")).toContain("no longer active");
    expect(getPlaybackErrorMessage("not_a_member")).toContain("no longer a member");
    expect(getPlaybackErrorMessage("invalid_track")).toContain("not available");
    expect(getPlaybackErrorMessage("unsupported_provider")).toContain("provider is not available");
    expect(getPlaybackErrorMessage("not_authenticated")).toBe(GENERIC_PLAYBACK_ERROR);
  });

  it("maps actionable Audius and autoplay errors", () => {
    expect(getPlaybackErrorMessage(new Error("Audius track unavailable."))).toContain(
      "unavailable",
    );
    expect(getPlaybackErrorMessage(new Error("Audius track gated or unavailable"))).toContain(
      "region",
    );
    expect(getPlaybackErrorMessage(new Error("Audius rate limit reached"))).toContain("shortly");
    expect(getPlaybackErrorMessage(new Error("autoplay blocked"))).toContain("Press play");
    expect(getPlaybackErrorMessage(new Error("Audius stream failed."))).toContain("Audius");
  });

  it("skips our own API error wrapper messages", () => {
    expect(getPlaybackErrorMessage(new Error("revision conflict"))).toContain("another window");
  });

  it("falls back for unknown errors", () => {
    expect(getPlaybackErrorMessage(new Error("boom"))).toBe(GENERIC_PLAYBACK_ERROR);
    expect(getPlaybackErrorMessage(undefined)).toBe(GENERIC_PLAYBACK_ERROR);
    expect(getPlaybackErrorMessage("")).toBe(GENERIC_PLAYBACK_ERROR);
  });
});
