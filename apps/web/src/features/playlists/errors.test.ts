import { describe, expect, it } from "vitest";

import { GENERIC_PLAYLIST_ERROR, getPlaylistErrorMessage } from "./errors";

describe("getPlaylistErrorMessage", () => {
  it("maps revision conflicts to a refresh hint", () => {
    expect(getPlaylistErrorMessage("playlist_revision_conflict")).toContain("Refreshing");
  });

  it("maps underscore messages (PostgREST style) too", () => {
    expect(getPlaylistErrorMessage("duplicate_playlist_name")).toContain("already exists");
    expect(getPlaylistErrorMessage("playlist_limit_reached")).toContain("limit");
    expect(getPlaylistErrorMessage("playlist_track_limit_reached")).toContain("full");
    expect(getPlaylistErrorMessage("playlist_not_found")).toContain("no longer exists");
    expect(getPlaylistErrorMessage("playlist_track_not_found")).toContain(
      "no longer in the playlist",
    );
    expect(getPlaylistErrorMessage("invalid_order")).toContain("reorder");
    expect(getPlaylistErrorMessage("invalid_track")).toContain("not available");
    expect(getPlaylistErrorMessage("not_a_member")).toContain("no longer a member");
    expect(getPlaylistErrorMessage("not_authenticated")).toBe(GENERIC_PLAYLIST_ERROR);
  });

  it("handles Error instances", () => {
    expect(getPlaylistErrorMessage(new Error("playlist revision conflict"))).toContain(
      "Refreshing",
    );
  });

  it("falls back for unknown errors", () => {
    expect(getPlaylistErrorMessage(new Error("boom"))).toBe(GENERIC_PLAYLIST_ERROR);
    expect(getPlaylistErrorMessage(undefined)).toBe(GENERIC_PLAYLIST_ERROR);
    expect(getPlaylistErrorMessage("")).toBe(GENERIC_PLAYLIST_ERROR);
  });
});
