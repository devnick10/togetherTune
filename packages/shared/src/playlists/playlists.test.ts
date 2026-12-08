import { describe, expect, it } from "vitest";

import {
  movePlaylistTrack,
  orderedPlaylistTrackIds,
  sortPlaylists,
  sortPlaylistTracks,
} from "./playlists";
import type { Playlist, PlaylistTrack } from "./playlists";

function track(overrides: Partial<PlaylistTrack> & Pick<PlaylistTrack, "id">): PlaylistTrack {
  return {
    position: 1,
    provider: "sample",
    catalogKey: "sample-tone-440",
    title: "Middle tone (440 Hz)",
    artist: null,
    durationMs: 120000,
    artworkUrl: null,
    addedBy: null,
    addedByName: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function playlist(overrides: Partial<Playlist> & Pick<Playlist, "id">): Playlist {
  return {
    name: "Road trip",
    createdBy: null,
    createdByName: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    tracks: [],
    ...overrides,
  };
}

describe("sortPlaylistTracks", () => {
  it("orders by position, then creation time, then id", () => {
    const tracks = [
      track({ id: "c", position: 2 }),
      track({ id: "b", position: 1, createdAt: "2026-01-02T00:00:00.000Z" }),
      track({ id: "a", position: 1, createdAt: "2026-01-01T00:00:00.000Z" }),
    ];
    expect(sortPlaylistTracks(tracks).map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input", () => {
    const tracks = [track({ id: "b", position: 2 }), track({ id: "a" })];
    const sorted = sortPlaylistTracks(tracks);
    expect(sorted.map((item) => item.id)).toEqual(["a", "b"]);
    expect(tracks.map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("sortPlaylists", () => {
  it("shows the newest playlist first", () => {
    const playlists = [
      playlist({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }),
      playlist({ id: "new", createdAt: "2026-02-01T00:00:00.000Z" }),
    ];
    expect(sortPlaylists(playlists).map((item) => item.id)).toEqual(["new", "old"]);
  });
});

describe("movePlaylistTrack", () => {
  const tracks = [
    track({ id: "a", position: 1 }),
    track({ id: "b", position: 2 }),
    track({ id: "c", position: 3 }),
  ];

  it("moves a track up or down", () => {
    expect(movePlaylistTrack(tracks, "b", -1)?.map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(movePlaylistTrack(tracks, "b", 1)?.map((item) => item.id)).toEqual(["a", "c", "b"]);
  });

  it("rejects missing tracks and moves past either edge", () => {
    expect(movePlaylistTrack(tracks, "missing", 1)).toBeNull();
    expect(movePlaylistTrack(tracks, "a", -1)).toBeNull();
    expect(movePlaylistTrack(tracks, "c", 1)).toBeNull();
  });
});

describe("orderedPlaylistTrackIds", () => {
  it("returns ids in display order", () => {
    expect(
      orderedPlaylistTrackIds([track({ id: "b", position: 2 }), track({ id: "a", position: 1 })]),
    ).toEqual(["a", "b"]);
  });
});
