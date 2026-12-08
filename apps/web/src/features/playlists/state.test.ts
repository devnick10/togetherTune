import { describe, expect, it } from "vitest";

import { parsePlaylistSnapshot } from "./state";

const rawTrack = {
  id: "22222222-2222-2222-2222-222222222222",
  position: 1,
  provider: "sample",
  catalog_key: "sample-tone-220",
  title: "Deep tone (220 Hz)",
  artist: null,
  duration_ms: 120000,
  artwork_url: null,
  added_by: "00000000-0000-0000-0000-000000000001",
  added_by_name: "Alice",
  created_at: "2026-01-01T00:00:00.000Z",
};

const rawPlaylist = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Road trip",
  created_by: "00000000-0000-0000-0000-000000000001",
  created_by_name: "Alice",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  tracks: [rawTrack],
};

describe("parsePlaylistSnapshot", () => {
  it("parses a valid snapshot and maps snake_case to client casing", () => {
    expect(parsePlaylistSnapshot({ revision: 3, playlists: [rawPlaylist] })).toEqual({
      revision: 3,
      playlists: [
        {
          id: rawPlaylist.id,
          name: "Road trip",
          createdBy: rawPlaylist.created_by,
          createdByName: "Alice",
          createdAt: rawPlaylist.created_at,
          updatedAt: rawPlaylist.updated_at,
          tracks: [
            {
              id: rawTrack.id,
              position: 1,
              provider: "sample",
              catalogKey: "sample-tone-220",
              title: "Deep tone (220 Hz)",
              artist: null,
              durationMs: 120000,
              artworkUrl: null,
              addedBy: rawTrack.added_by,
              addedByName: "Alice",
              createdAt: rawTrack.created_at,
            },
          ],
        },
      ],
    });
  });

  it("accepts empty snapshots and optional metadata", () => {
    const parsed = parsePlaylistSnapshot({ revision: 0, playlists: [] });
    expect(parsed).toEqual({ revision: 0, playlists: [] });

    const optional = parsePlaylistSnapshot({
      revision: 1,
      playlists: [
        {
          ...rawPlaylist,
          created_by: null,
          created_by_name: null,
          tracks: [
            {
              ...rawTrack,
              artist: "Someone",
              artwork_url: "https://example.com/art.jpg",
              added_by: null,
              added_by_name: null,
            },
          ],
        },
      ],
    });
    expect(optional?.playlists[0]?.createdBy).toBeNull();
    expect(optional?.playlists[0]?.tracks[0]?.artist).toBe("Someone");
    expect(optional?.playlists[0]?.tracks[0]?.artworkUrl).toBe("https://example.com/art.jpg");
    expect(optional?.playlists[0]?.tracks[0]?.addedBy).toBeNull();
  });

  it.each([
    null,
    undefined,
    "nope",
    42,
    { revision: "1", playlists: [] },
    { revision: 1.5, playlists: [] },
    { revision: -1, playlists: [] },
    { revision: 1 },
    { revision: 1, playlists: "[]" },
    { revision: 1, playlists: [null] },
    { revision: 1, playlists: [{ ...rawPlaylist, id: "" }] },
    { revision: 1, playlists: [{ ...rawPlaylist, name: "" }] },
    { revision: 1, playlists: [{ ...rawPlaylist, created_at: "" }] },
    { revision: 1, playlists: [{ ...rawPlaylist, tracks: [null] }] },
    { revision: 1, playlists: [{ ...rawPlaylist, tracks: [{ ...rawTrack, position: 0 }] }] },
    { revision: 1, playlists: [{ ...rawPlaylist, tracks: [{ ...rawTrack, provider: "" }] }] },
    { revision: 1, playlists: [{ ...rawPlaylist, tracks: [{ ...rawTrack, title: "" }] }] },
    {
      revision: 1,
      playlists: [{ ...rawPlaylist, tracks: [{ ...rawTrack, duration_ms: 0 }] }],
    },
    {
      revision: 1,
      playlists: [{ ...rawPlaylist, tracks: [{ ...rawTrack, created_at: "" }] }],
    },
  ] as const)("rejects malformed snapshot %#", (raw) => {
    expect(parsePlaylistSnapshot(raw)).toBeNull();
  });
});
